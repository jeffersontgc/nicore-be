import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { FetchInventoryBalancesArgs } from '../dto/fetch-inventory-balances.args';
import { FetchInventoryMovementsArgs } from '../dto/fetch-inventory-movements.args';
import { InventoryAdjustment } from '../entities/inventory-adjustment.entity';
import { InventoryBalance } from '../entities/inventory-balance.entity';
import { InventoryCount } from '../entities/inventory-count.entity';
import { StockTransfer } from '../entities/stock-transfer.entity';
import {
  InventoryBalancesPaginated,
  InventoryMovementsPaginated,
} from '../models/inventory';
import { InventoryService } from '../services/inventory.service';

/**
 * Resolver de inventario.
 * Solo queries de lectura; el identificador público siempre es uuid.
 */
@Resolver(() => InventoryBalance)
export class InventoryResolver {
  constructor(private readonly inventoryService: InventoryService) {}

  /** Listado paginado de saldos de inventario. */
  @UseGuards(GqlAuthGuard)
  @Query(() => InventoryBalancesPaginated, { name: 'inventoryBalances' })
  inventoryBalances(
    @Args() args: FetchInventoryBalancesArgs,
  ): Promise<InventoryBalancesPaginated> {
    return this.inventoryService.findAllBalances(args);
  }

  /** Listado paginado de movimientos de inventario. */
  @UseGuards(GqlAuthGuard)
  @Query(() => InventoryMovementsPaginated, { name: 'inventoryMovements' })
  inventoryMovements(
    @Args() args: FetchInventoryMovementsArgs,
  ): Promise<InventoryMovementsPaginated> {
    return this.inventoryService.findAllMovements(args);
  }

  /** Obtiene un ajuste de inventario por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => InventoryAdjustment, { name: 'inventoryAdjustment' })
  inventoryAdjustment(
    @Args('uuid') uuid: string,
  ): Promise<InventoryAdjustment> {
    return this.inventoryService.findOneAdjustment(uuid);
  }

  /** Obtiene un traslado de stock por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => StockTransfer, { name: 'stockTransfer' })
  stockTransfer(@Args('uuid') uuid: string): Promise<StockTransfer> {
    return this.inventoryService.findOneStockTransfer(uuid);
  }

  /** Obtiene un conteo de inventario por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => InventoryCount, { name: 'inventoryCount' })
  inventoryCount(@Args('uuid') uuid: string): Promise<InventoryCount> {
    return this.inventoryService.findOneCount(uuid);
  }
}
