import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { CashRegister } from '../entities/cash-register.entity';
import { FetchCashRegistersArgs } from '../dto/fetch-cash-registers.args';

/** Servicio de consulta de cajas registradoras. */
@Injectable()
export class CashRegistersService {
  constructor(
    @InjectRepository(CashRegister)
    private readonly cashRegistersRepo: Repository<CashRegister>,
  ) {}

  /** Lista paginada de cajas registradoras con búsqueda y filtro opcionales. */
  async findAll(args: FetchCashRegistersArgs) {
    const { page, take, search, isActive } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<CashRegister> = {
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

  /** Obtiene una caja registradora por su UUID público. */
  async findOne(uuid: string): Promise<CashRegister> {
    const cashRegister = await this.cashRegistersRepo.findOne({
      where: { uuid },
      relations: { store: true, storeBranch: true },
    });
    if (!cashRegister) {
      throw new NotFoundException(`Caja registradora ${uuid} no encontrada`);
    }
    return cashRegister;
  }
}
