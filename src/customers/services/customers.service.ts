import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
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
  async findAll(args: FetchCustomersArgs) {
    const { page, take, search, status, type } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<Customer> = {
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

  /** Obtiene un cliente por su UUID público. */
  async findOne(uuid: string): Promise<Customer> {
    const customer = await this.customersRepo.findOne({
      where: { uuid },
      relations: { store: true, priceList: true },
    });
    if (!customer) {
      throw new NotFoundException(`Cliente ${uuid} no encontrado`);
    }
    return customer;
  }

  /** Lista las direcciones de un cliente identificado por su UUID. */
  async findAllAddresses(customerUuid: string): Promise<CustomerAddress[]> {
    const customer = await this.customersRepo.findOne({
      where: { uuid: customerUuid },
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
