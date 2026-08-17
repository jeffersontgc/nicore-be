import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { CashSessionStatus } from '../../utils/enums';
import { CashRegister } from '../entities/cash-register.entity';
import { CashRegisterSession } from '../entities/cash-register-session.entity';
import { FetchCashRegistersArgs } from '../dto/fetch-cash-registers.args';
import {
  CreateCashRegisterInput,
  UpdateCashRegisterInput,
} from '../dto/cash-register.input';

/**
 * Servicio de consulta de cajas registradoras.
 *
 * La caja cuelga de una sucursal, pero el aislamiento se aplica por `storeId`:
 * es la tienda —no la sucursal— la unidad que resuelve y verifica TenantGuard.
 */
@Injectable()
export class CashRegistersService {
  constructor(
    @InjectRepository(CashRegister)
    private readonly cashRegistersRepo: Repository<CashRegister>,
    @InjectRepository(CashRegisterSession)
    private readonly sessionsRepo: Repository<CashRegisterSession>,
    @InjectRepository(StoreBranch)
    private readonly branchesRepo: Repository<StoreBranch>,
  ) {}

  /** Lista paginada de cajas registradoras con búsqueda y filtro opcionales. */
  async findAll(scope: TenantScope, args: FetchCashRegistersArgs) {
    const { page, take, search, isActive } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera.
    const baseWhere: FindOptionsWhere<CashRegister> = {
      storeId: In(scope.effectiveStoreIds),
      ...(isActive !== undefined && { isActive }),
    };

    const where = search
      ? [
          { ...baseWhere, name: ILike(`%${search}%`) },
          { ...baseWhere, code: ILike(`%${search}%`) },
        ]
      : baseWhere;

    // La tabla no tiene created_at, se ordena por id descendente.
    //
    // La sucursal viene siempre: `CashRegister.storeBranch` no es nulable en el
    // esquema de GraphQL, así que una caja sin ella hace fallar la consulta
    // entera con "Cannot return null for non-nullable field".
    const [data, total] = await this.cashRegistersRepo.findAndCount({
      where,
      relations: { storeBranch: true },
      skip,
      take,
      order: { id: 'DESC' },
    });

    const lastPage = Math.ceil(total / take);
    return {
      data,
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /**
   * Obtiene una caja registradora por su UUID público.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así una
   * caja de otra tienda devuelve "no encontrada" en lugar de revelar que
   * existe pero no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<CashRegister> {
    const cashRegister = await this.cashRegistersRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: { store: true, storeBranch: true },
    });
    if (!cashRegister) {
      throw new NotFoundException(`Caja registradora ${uuid} no encontrada`);
    }
    return cashRegister;
  }

  /**
   * Crea una caja en una sucursal.
   *
   * El código único por sucursal lo garantiza el índice del esquema; aquí se
   * comprueba antes solo para poder decir cuál se repite. La condición de
   * carrera la sigue atajando la base: el `catch` traduce el 23505.
   */
  async create(
    scope: TenantScope,
    input: CreateCashRegisterInput,
  ): Promise<CashRegister> {
    const storeId = this.singleStoreId(scope);
    const branch = await this.branchesRepo.findOne({
      where: { uuid: input.branchUuid, storeId },
    });
    if (!branch) {
      throw new NotFoundException(`Sucursal ${input.branchUuid} no encontrada`);
    }

    const code = input.code.trim().toUpperCase();
    const taken = await this.cashRegistersRepo.findOne({
      where: { storeBranchId: branch.id, code },
    });
    if (taken) {
      throw new ConflictException(
        `Ya hay una caja con el código ${code} en ${branch.name}.`,
      );
    }

    try {
      const created = await this.cashRegistersRepo.save(
        this.cashRegistersRepo.create({
          uuid: uuidv4(),
          storeId,
          storeBranchId: branch.id,
          name: input.name.trim(),
          code,
          isActive: true,
        }),
      );
      // Se relee con sus relaciones: `save` devuelve solo las columnas, y
      // `store` y `storeBranch` no son nulables en el esquema de GraphQL.
      return await this.findOne(scope, created.uuid);
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException(
          `Ya hay una caja con el código ${code} en ${branch.name}.`,
        );
      }
      throw error;
    }
  }

  /** Renombra, recodifica o desactiva una caja. La sucursal no se toca. */
  async update(
    scope: TenantScope,
    input: UpdateCashRegisterInput,
  ): Promise<CashRegister> {
    const cashRegister = await this.findOne(scope, input.uuid);
    const code = input.code?.trim().toUpperCase();

    if (code && code !== cashRegister.code) {
      const taken = await this.cashRegistersRepo.findOne({
        where: { storeBranchId: cashRegister.storeBranchId, code },
      });
      if (taken) {
        throw new ConflictException(
          `Ya hay otra caja con el código ${code} en esta sucursal.`,
        );
      }
    }

    // Desactivar con un turno abierto dejaría ese turno sin caja donde
    // cerrarse, y el dinero contado sin sitio donde anotarse.
    if (input.isActive === false) {
      const open = await this.sessionsRepo.count({
        where: {
          cashRegisterId: cashRegister.id,
          status: CashSessionStatus.OPEN,
        },
      });
      if (open > 0) {
        throw new BadRequestException(
          `La caja ${cashRegister.name} tiene un turno abierto. Cerralo antes de desactivarla.`,
        );
      }
    }

    await this.cashRegistersRepo.update(cashRegister.id, {
      ...(input.name !== undefined && { name: input.name.trim() }),
      ...(code !== undefined && { code }),
      ...(input.isActive !== undefined && { isActive: input.isActive }),
    });

    return this.findOne(scope, input.uuid);
  }

  /**
   * La caja se crea siempre en una tienda concreta.
   *
   * `storeUuid` es obligatorio en la entrada y TenantGuard ya lo verificó; si
   * faltara, es que el resolver olvidó el guard.
   */
  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar en qué tienda se crea la caja.',
      );
    }
    return scope.requestedStoreId;
  }
}
