import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { Customer } from '../entities/customer.entity';
import { CustomerAddress } from '../entities/customer-address.entity';
import { FetchCustomersArgs } from '../dto/fetch-customers.args';

/** Servicio de consulta de clientes y sus direcciones. */
@Injectable()
export class CustomersService {
  constructor(
    @InjectRepository(Customer)
    private readonly customersRepo: Repository<Customer>,
    @InjectRepository(CustomerAddress)
    private readonly addressesRepo: Repository<CustomerAddress>,
  ) {}

  /** Lista paginada de clientes con búsqueda y filtros opcionales. */
  async findAll(scope: TenantScope, args: FetchCustomersArgs) {
    const { page, take, search, status, type } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera.
    const baseWhere: FindOptionsWhere<Customer> = {
      storeId: In(scope.effectiveStoreIds),
      ...(status && { status }),
      ...(type && { type }),
    };

    const where = search
      ? [
          { ...baseWhere, firstname: ILike(`%${search}%`) },
          { ...baseWhere, lastname: ILike(`%${search}%`) },
          { ...baseWhere, businessName: ILike(`%${search}%`) },
          { ...baseWhere, email: ILike(`%${search}%`) },
          { ...baseWhere, identityDocument: ILike(`%${search}%`) },
        ]
      : baseWhere;

    const [data, total] = await this.customersRepo.findAndCount({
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

  /**
   * Obtiene un cliente por su UUID público.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así un
   * cliente de otra tienda devuelve "no encontrado" en lugar de revelar que
   * existe pero no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<Customer> {
    const customer = await this.customersRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: { store: true, priceList: true },
    });
    if (!customer) {
      throw new NotFoundException(`Cliente ${uuid} no encontrado`);
    }
    return customer;
  }

  /**
   * Lista las direcciones de un cliente identificado por su UUID.
   *
   * Las direcciones no llevan tienda propia: llegan por relación al cliente,
   * así que basta con acotar la búsqueda del padre. Si el cliente es de otra
   * tienda, la consulta muere aquí y nunca se leen sus direcciones.
   */
  async findAllAddresses(
    scope: TenantScope,
    customerUuid: string,
  ): Promise<CustomerAddress[]> {
    const customer = await this.customersRepo.findOne({
      where: { uuid: customerUuid, storeId: In(scope.effectiveStoreIds) },
    });
    if (!customer) {
      throw new NotFoundException(`Cliente ${customerUuid} no encontrado`);
    }
    return this.addressesRepo.find({
      where: { customerId: customer.id },
      order: { isDefault: 'DESC', createdAt: 'DESC' },
    });
  }
}
