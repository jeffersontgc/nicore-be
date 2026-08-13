import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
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
  async findAll(scope: TenantScope, args: FetchDeliveriesArgs) {
    const { page, take, search, status } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera. El `storeUuid` de
    // los argumentos ya lo resolvió TenantGuard dentro del alcance.
    const baseWhere: FindOptionsWhere<Delivery> = {
      storeId: In(scope.effectiveStoreIds),
    };
    if (status) baseWhere.status = status;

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

  /**
   * Obtiene una entrega por su uuid con sus relaciones directas.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así una
   * entrega de otra tienda devuelve "no encontrada" en lugar de revelar que
   * existe pero no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<Delivery> {
    const delivery = await this.deliveryRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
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
