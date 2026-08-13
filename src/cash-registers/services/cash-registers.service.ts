import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { CashRegister } from '../entities/cash-register.entity';
import { FetchCashRegistersArgs } from '../dto/fetch-cash-registers.args';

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
    const [data, total] = await this.cashRegistersRepo.findAndCount({
      where,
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
}
