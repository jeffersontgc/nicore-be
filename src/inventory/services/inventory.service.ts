import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { FetchInventoryBalancesArgs } from '../dto/fetch-inventory-balances.args';
import { FetchInventoryMovementsArgs } from '../dto/fetch-inventory-movements.args';
import { InventoryAdjustment } from '../entities/inventory-adjustment.entity';
import { InventoryBalance } from '../entities/inventory-balance.entity';
import { InventoryCount } from '../entities/inventory-count.entity';
import { InventoryMovement } from '../entities/inventory-movement.entity';
import { StockTransfer } from '../entities/stock-transfer.entity';

/**
 * Servicio de inventario.
 * Solo expone consultas básicas (sin mutaciones por ahora).
 */
@Injectable()
export class InventoryService {
  constructor(
    @InjectRepository(InventoryBalance)
    private readonly balanceRepo: Repository<InventoryBalance>,
    @InjectRepository(InventoryMovement)
    private readonly movementRepo: Repository<InventoryMovement>,
    @InjectRepository(InventoryAdjustment)
    private readonly adjustmentRepo: Repository<InventoryAdjustment>,
    @InjectRepository(StockTransfer)
    private readonly stockTransferRepo: Repository<StockTransfer>,
    @InjectRepository(InventoryCount)
    private readonly countRepo: Repository<InventoryCount>,
  ) {}

  /** Listado paginado de saldos de inventario con filtros opcionales. */
  async findAllBalances(args: FetchInventoryBalancesArgs) {
    const { page, take, productVariantUuid, storeBranchUuid } = args;
    const skip = (page - 1) * take;

    const where: FindOptionsWhere<InventoryBalance> = {};
    if (productVariantUuid) where.productVariant = { uuid: productVariantUuid };
    if (storeBranchUuid) where.storeBranch = { uuid: storeBranchUuid };

    const [data, total] = await this.balanceRepo.findAndCount({
      where,
      relations: { productVariant: true, storeBranch: true },
      skip,
      take,
      order: { updatedAt: 'DESC' },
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

  /** Listado paginado de movimientos de inventario con filtros opcionales. */
  async findAllMovements(args: FetchInventoryMovementsArgs) {
    const { page, take, productVariantUuid, storeBranchUuid } = args;
    const skip = (page - 1) * take;

    const where: FindOptionsWhere<InventoryMovement> = {};
    if (productVariantUuid) where.productVariant = { uuid: productVariantUuid };
    if (storeBranchUuid) where.storeBranch = { uuid: storeBranchUuid };

    const [data, total] = await this.movementRepo.findAndCount({
      where,
      relations: { productVariant: true, storeBranch: true },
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

  /** Obtiene un ajuste de inventario por su uuid con sus relaciones directas. */
  async findOneAdjustment(uuid: string): Promise<InventoryAdjustment> {
    const adjustment = await this.adjustmentRepo.findOne({
      where: { uuid },
      relations: {
        store: true,
        storeBranch: true,
        createdByUser: true,
        postedByUser: true,
        items: { productVariant: true },
      },
    });
    if (!adjustment) {
      throw new NotFoundException(`Ajuste de inventario ${uuid} no encontrado`);
    }
    return adjustment;
  }

  /** Obtiene un traslado de stock por su uuid con sus relaciones directas. */
  async findOneStockTransfer(uuid: string): Promise<StockTransfer> {
    const transfer = await this.stockTransferRepo.findOne({
      where: { uuid },
      relations: {
        store: true,
        sourceBranch: true,
        destinationBranch: true,
        requestedByUser: true,
        approvedByUser: true,
        receivedByUser: true,
        items: { productVariant: true },
      },
    });
    if (!transfer) {
      throw new NotFoundException(`Traslado de stock ${uuid} no encontrado`);
    }
    return transfer;
  }

  /** Obtiene un conteo de inventario por su uuid con sus relaciones directas. */
  async findOneCount(uuid: string): Promise<InventoryCount> {
    const count = await this.countRepo.findOne({
      where: { uuid },
      relations: {
        store: true,
        storeBranch: true,
        startedByUser: true,
        completedByUser: true,
        items: { productVariant: true },
      },
    });
    if (!count) {
      throw new NotFoundException(`Conteo de inventario ${uuid} no encontrado`);
    }
    return count;
  }
}
