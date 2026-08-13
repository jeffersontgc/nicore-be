import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchPurchaseOrdersArgs } from '../dto/fetch-purchase-orders.args';
import { FetchPurchasesArgs } from '../dto/fetch-purchases.args';
import { PurchaseOrder } from '../entities/purchase-order.entity';
import { Purchase } from '../entities/purchase.entity';

/**
 * Servicio de compras y órdenes de compra.
 * Solo expone consultas básicas (sin mutaciones por ahora).
 *
 * Tanto `purchases` como `purchase_orders` tienen columna `store_id`, así que
 * el alcance se aplica directamente sobre ella sin pasar por la sucursal.
 */
@Injectable()
export class PurchasesService {
  constructor(
    @InjectRepository(Purchase)
    private readonly purchaseRepo: Repository<Purchase>,
    @InjectRepository(PurchaseOrder)
    private readonly purchaseOrderRepo: Repository<PurchaseOrder>,
  ) {}

  /** Listado paginado de compras con búsqueda y filtros opcionales. */
  async findAll(scope: TenantScope, args: FetchPurchasesArgs) {
    const { page, take, search, storeBranchUuid, supplierUuid, status } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera.
    const baseWhere: FindOptionsWhere<Purchase> = {
      storeId: In(scope.effectiveStoreIds),
    };
    if (status) baseWhere.status = status;
    if (storeBranchUuid) baseWhere.storeBranch = { uuid: storeBranchUuid };
    if (supplierUuid) baseWhere.supplier = { uuid: supplierUuid };

    const where = search
      ? [{ ...baseWhere, purchaseNumber: ILike(`%${search}%`) }]
      : baseWhere;

    const [data, total] = await this.purchaseRepo.findAndCount({
      where,
      relations: { supplier: true },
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
   * Obtiene una compra por su uuid con sus relaciones directas.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así una
   * compra de otra tienda devuelve "no encontrada" en lugar de revelar que
   * existe pero no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<Purchase> {
    const purchase = await this.purchaseRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: { supplier: true, items: true },
    });
    if (!purchase) {
      throw new NotFoundException(`Compra ${uuid} no encontrada`);
    }
    return purchase;
  }

  /** Listado paginado de órdenes de compra con búsqueda y filtros opcionales. */
  async findAllOrders(scope: TenantScope, args: FetchPurchaseOrdersArgs) {
    const { page, take, search, storeBranchUuid, supplierUuid, status } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera.
    const baseWhere: FindOptionsWhere<PurchaseOrder> = {
      storeId: In(scope.effectiveStoreIds),
    };
    if (status) baseWhere.status = status;
    if (storeBranchUuid) baseWhere.storeBranch = { uuid: storeBranchUuid };
    if (supplierUuid) baseWhere.supplier = { uuid: supplierUuid };

    const where = search
      ? [{ ...baseWhere, orderNumber: ILike(`%${search}%`) }]
      : baseWhere;

    const [data, total] = await this.purchaseOrderRepo.findAndCount({
      where,
      relations: { supplier: true },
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
   * Obtiene una orden de compra por su uuid con sus relaciones directas.
   *
   * El alcance entra en el `where`, no en una comprobación posterior.
   */
  async findOneOrder(scope: TenantScope, uuid: string): Promise<PurchaseOrder> {
    const purchaseOrder = await this.purchaseOrderRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: { supplier: true, items: true },
    });
    if (!purchaseOrder) {
      throw new NotFoundException(`Orden de compra ${uuid} no encontrada`);
    }
    return purchaseOrder;
  }
}
