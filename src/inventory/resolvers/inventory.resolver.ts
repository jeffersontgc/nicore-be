import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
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
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => InventoryBalance)
@UseGuards(GqlAuthGuard, TenantGuard)
export class InventoryResolver {
  constructor(private readonly inventoryService: InventoryService) {}

  /** Listado paginado de saldos de inventario. */
  @Query(() => InventoryBalancesPaginated, { name: 'inventoryBalances' })
  inventoryBalances(
    @Tenant() scope: TenantScope,
    @Args() args: FetchInventoryBalancesArgs,
  ): Promise<InventoryBalancesPaginated> {
    return this.inventoryService.findAllBalances(scope, args);
  }

  /** Listado paginado de movimientos de inventario. */
  @Query(() => InventoryMovementsPaginated, { name: 'inventoryMovements' })
  inventoryMovements(
    @Tenant() scope: TenantScope,
    @Args() args: FetchInventoryMovementsArgs,
  ): Promise<InventoryMovementsPaginated> {
    return this.inventoryService.findAllMovements(scope, args);
  }

  /** Obtiene un ajuste de inventario por uuid. */
  @Query(() => InventoryAdjustment, { name: 'inventoryAdjustment' })
  inventoryAdjustment(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<InventoryAdjustment> {
    return this.inventoryService.findOneAdjustment(scope, uuid);
  }

  /** Obtiene un traslado de stock por uuid. */
  @Query(() => StockTransfer, { name: 'stockTransfer' })
  stockTransfer(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<StockTransfer> {
    return this.inventoryService.findOneStockTransfer(scope, uuid);
  }

  /** Obtiene un conteo de inventario por uuid. */
  @Query(() => InventoryCount, { name: 'inventoryCount' })
  inventoryCount(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<InventoryCount> {
    return this.inventoryService.findOneCount(scope, uuid);
  }
}
