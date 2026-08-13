import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { FetchDeliveriesArgs } from '../dto/fetch-deliveries.args';
import { Delivery } from '../entities/delivery.entity';

/**
 * Servicio de entregas.
 * Solo expone consultas de lectura (sin mutaciones por ahora).
 */
@Injectable()
export class DeliveriesService {
  constructor(
    @InjectRepository(Delivery)
    private readonly deliveryRepo: Repository<Delivery>,
  ) {}

  /** Listado paginado de entregas con búsqueda y filtros opcionales. */
  async findAll(args: FetchDeliveriesArgs) {
    const { page, take, search, status, storeUuid } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<Delivery> = {};
    if (status) baseWhere.status = status;
    if (storeUuid) baseWhere.store = { uuid: storeUuid };

    const where = search
      ? [{ ...baseWhere, deliveryNumber: ILike(`%${search}%`) }]
      : baseWhere;

    const [data, total] = await this.deliveryRepo.findAndCount({
      where,
      relations: { store: true, storeBranch: true, customer: true },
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

  /** Obtiene una entrega por su uuid con sus relaciones directas. */
  async findOne(uuid: string): Promise<Delivery> {
    const delivery = await this.deliveryRepo.findOne({
      where: { uuid },
      relations: {
        store: true,
        storeBranch: true,
        customer: true,
        sale: true,
        salesOrder: true,
        items: { productVariant: true },
        deliveryAddress: true,
      },
    });
    if (!delivery) {
      throw new NotFoundException(`Entrega ${uuid} no encontrada`);
    }
    return delivery;
  }
}
