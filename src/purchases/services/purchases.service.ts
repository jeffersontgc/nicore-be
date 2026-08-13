import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { FetchPurchaseOrdersArgs } from '../dto/fetch-purchase-orders.args';
import { FetchPurchasesArgs } from '../dto/fetch-purchases.args';
import { PurchaseOrder } from '../entities/purchase-order.entity';
import { Purchase } from '../entities/purchase.entity';

/**
 * Servicio de compras y órdenes de compra.
 * Solo expone consultas básicas (sin mutaciones por ahora).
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
  async findAll(args: FetchPurchasesArgs) {
    const { page, take, search, storeBranchUuid, supplierUuid, status } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<Purchase> = {};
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

  /** Obtiene una compra por su uuid con sus relaciones directas. */
  async findOne(uuid: string): Promise<Purchase> {
    const purchase = await this.purchaseRepo.findOne({
      where: { uuid },
      relations: { supplier: true, items: true },
    });
    if (!purchase) {
      throw new NotFoundException(`Compra ${uuid} no encontrada`);
    }
    return purchase;
  }

  /** Listado paginado de órdenes de compra con búsqueda y filtros opcionales. */
  async findAllOrders(args: FetchPurchaseOrdersArgs) {
    const { page, take, search, storeBranchUuid, supplierUuid, status } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<PurchaseOrder> = {};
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

  /** Obtiene una orden de compra por su uuid con sus relaciones directas. */
  async findOneOrder(uuid: string): Promise<PurchaseOrder> {
    const purchaseOrder = await this.purchaseOrderRepo.findOne({
      where: { uuid },
      relations: { supplier: true, items: true },
    });
    if (!purchaseOrder) {
      throw new NotFoundException(`Orden de compra ${uuid} no encontrada`);
    }
    return purchaseOrder;
  }
}
