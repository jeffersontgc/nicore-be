import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';

import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchSaleReturnsArgs } from '../dto/fetch-sale-returns.args';
import { ReturnableSale, SaleReturnsView } from '../models/sale-return-views';
import { SaleReturnViewsService } from '../services/sale-return-views.service';

/**
 * Las lecturas de la devolución de venta.
 *
 * `TenantGuard` y nada más, igual que el cobro: **quien atiende el mostrador es
 * quien recibe la devolución**, y el dueño no está la mitad del día. La
 * mutación que la escribe vive en `CheckoutResolver`, con los demás actos del
 * mostrador.
 */
@Resolver(() => SaleReturnsView)
@UseGuards(GqlAuthGuard, TenantGuard)
export class SaleReturnsResolver {
  constructor(private readonly views: SaleReturnViewsService) {}

  /**
   * Busca la venta que el cliente trae, por el número del ticket.
   *
   * Devuelve `null` si no existe, en vez de un error: en el mostrador se teclea
   * mal, y "no encontré esa venta" es una respuesta, no un fallo.
   */
  @Query(() => ReturnableSale, { nullable: true })
  returnableSale(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid: string | undefined,
    @Args('saleNumber', { type: () => String }) saleNumber: string,
  ): Promise<ReturnableSale | null> {
    return this.views.findReturnable(scope, saleNumber);
  }

  /** El historial de devoluciones, con los totales del filtro. */
  @Query(() => SaleReturnsView)
  saleReturnsView(
    @Tenant() scope: TenantScope,
    @Args() args: FetchSaleReturnsArgs,
  ): Promise<SaleReturnsView> {
    return this.views.findAll(scope, args);
  }
}
