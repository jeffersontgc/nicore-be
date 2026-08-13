import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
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
 */
@Resolver(() => Purchase)
export class PurchasesResolver {
  constructor(private readonly purchasesService: PurchasesService) {}

  /** Listado paginado de compras. */
  @UseGuards(GqlAuthGuard)
  @Query(() => PurchasesPaginated, { name: 'purchases' })
  purchases(@Args() args: FetchPurchasesArgs): Promise<PurchasesPaginated> {
    return this.purchasesService.findAll(args);
  }

  /** Obtiene una compra por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => Purchase, { name: 'purchase' })
  purchase(@Args('uuid') uuid: string): Promise<Purchase> {
    return this.purchasesService.findOne(uuid);
  }

  /** Listado paginado de órdenes de compra. */
  @UseGuards(GqlAuthGuard)
  @Query(() => PurchaseOrdersPaginated, { name: 'purchaseOrders' })
  purchaseOrders(
    @Args() args: FetchPurchaseOrdersArgs,
  ): Promise<PurchaseOrdersPaginated> {
    return this.purchasesService.findAllOrders(args);
  }

  /** Obtiene una orden de compra por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => PurchaseOrder, { name: 'purchaseOrder' })
  purchaseOrder(@Args('uuid') uuid: string): Promise<PurchaseOrder> {
    return this.purchasesService.findOneOrder(uuid);
  }
}
