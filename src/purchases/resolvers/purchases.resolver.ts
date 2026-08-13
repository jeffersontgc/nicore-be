import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchPurchaseOrdersArgs } from '../dto/fetch-purchase-orders.args';
import { FetchPurchasesArgs } from '../dto/fetch-purchases.args';
import { PurchaseOrder } from '../entities/purchase-order.entity';
import { Purchase } from '../entities/purchase.entity';
import {
  PurchaseOrdersPaginated,
  PurchasesPaginated,
} from '../models/purchases';
import { PurchasesService } from '../services/purchases.service';

/**
 * Resolver de compras y órdenes de compra.
 * Solo queries de lectura; el identificador público siempre es uuid.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => Purchase)
@UseGuards(GqlAuthGuard, TenantGuard)
export class PurchasesResolver {
  constructor(private readonly purchasesService: PurchasesService) {}

  /** Listado paginado de compras. */
  @Query(() => PurchasesPaginated, { name: 'purchases' })
  purchases(
    @Tenant() scope: TenantScope,
    @Args() args: FetchPurchasesArgs,
  ): Promise<PurchasesPaginated> {
    return this.purchasesService.findAll(scope, args);
  }

  /** Obtiene una compra por uuid. */
  @Query(() => Purchase, { name: 'purchase' })
  purchase(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<Purchase> {
    return this.purchasesService.findOne(scope, uuid);
  }

  /** Listado paginado de órdenes de compra. */
  @Query(() => PurchaseOrdersPaginated, { name: 'purchaseOrders' })
  purchaseOrders(
    @Tenant() scope: TenantScope,
    @Args() args: FetchPurchaseOrdersArgs,
  ): Promise<PurchaseOrdersPaginated> {
    return this.purchasesService.findAllOrders(scope, args);
  }

  /** Obtiene una orden de compra por uuid. */
  @Query(() => PurchaseOrder, { name: 'purchaseOrder' })
  purchaseOrder(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<PurchaseOrder> {
    return this.purchasesService.findOneOrder(scope, uuid);
  }
}
