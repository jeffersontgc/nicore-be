import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { Supplier } from '../entities/supplier.entity';
import { FetchSuppliersArgs } from '../dto/fetch-suppliers.args';

/** Servicio de consultas básicas sobre proveedores. */
@Injectable()
export class SuppliersService {
  constructor(
    @InjectRepository(Supplier)
    private readonly suppliersRepo: Repository<Supplier>,
  ) {}

  /** Lista proveedores paginados con búsqueda y filtros opcionales. */
  async findAll(args: FetchSuppliersArgs) {
    const { page, take, search, status, type } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<Supplier> = {
      ...(status ? { status } : {}),
      ...(type ? { type } : {}),
    };

    const where = search
      ? [
          { ...baseWhere, businessName: ILike(`%${search}%`) },
          { ...baseWhere, firstname: ILike(`%${search}%`) },
          { ...baseWhere, lastname: ILike(`%${search}%`) },
          { ...baseWhere, supplierCode: ILike(`%${search}%`) },
          { ...baseWhere, email: ILike(`%${search}%`) },
        ]
      : baseWhere;

    const [data, total] = await this.suppliersRepo.findAndCount({
      where,
      skip,
      take,
      order: { createdAt: 'DESC' },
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

  /** Obtiene un proveedor por su UUID con contactos y direcciones. */
  async findOne(uuid: string): Promise<Supplier> {
    const supplier = await this.suppliersRepo.findOne({
      where: { uuid },
      relations: { contacts: true, addresses: true },
    });
    if (!supplier) {
      throw new NotFoundException(`Proveedor ${uuid} no encontrado`);
    }
    return supplier;
  }
}
