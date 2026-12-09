import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import { CancelSaleInput, CreateSaleInput } from '../dto/create-sale.input';
import { CreateSaleReturnInput } from '../dto/sale-return.input';
import { SalePreview } from '../models/sale-preview';
import { SaleReceipt } from '../models/sale-receipt';
import { CheckoutService } from '../services/checkout.service';
import { SaleReturnsService } from '../services/sale-returns.service';

/**
 * Las mutaciones del punto de venta.
 *
 * Separadas del resolver de consulta de ventas porque son dos
 * responsabilidades distintas: aquel lista e inspecciona documentos ya
 * emitidos; este los emite, y al hacerlo mueve inventario, caja y fiado.
 *
 * `TenantGuard` y nada más: **cobrar es lo que hace el vendedor**. Poner aquí
 * `StoreOwnerGuard` dejaría la tienda sin poder vender cuando el dueño no está,
 * que es la mitad del día.
 */
@Resolver(() => SaleReceipt)
@UseGuards(GqlAuthGuard, TenantGuard)
export class CheckoutResolver {
  constructor(
    private readonly checkout: CheckoutService,
    private readonly returns: SaleReturnsService,
  ) {}

  /**
   * Cobra una venta.
   *
   * Devuelve el ticket y no un `SuccessResponse` —la excepción del backend— por
   * lo que explica `SaleReceipt`: al cobrar hay que imprimir y decir el vuelto,
   * y una segunda consulta en ese momento es la peor que se puede pedir.
   */
  @Mutation(() => SaleReceipt)
  createSale(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreateSaleInput,
  ): Promise<SaleReceipt> {
    return this.checkout.createSale(scope, user.id, user.tenant.id, input);
  }

  /**
   * Totales que cobraría `createSale` con este carrito. No escribe nada ni
   * exige caja abierta; mismos guards que cobrar.
   */
  @Query(() => SalePreview)
  previewSale(
    @Tenant() scope: TenantScope,
    @Args('input') input: CreateSaleInput,
  ): Promise<SalePreview> {
    return this.checkout.previewSale(scope, input);
  }

  /** Guarda la venta sin cobrarla, para atender a otro cliente. */
  @Mutation(() => SaleReceipt)
  parkSale(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreateSaleInput,
  ): Promise<SaleReceipt> {
    return this.checkout.parkSale(scope, user.id, user.tenant.id, input);
  }

  /** Descarta una venta pausada. Nunca movió nada, así que se borra. */
  @Mutation(() => SuccessResponse)
  async discardParkedSale(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    const descartada = await this.checkout.discardParkedSale(scope, uuid);
    return {
      status: 'ok',
      uuid: descartada,
      message: 'Venta pausada descartada',
    };
  }

  /** Anula una venta del turno abierto: devuelve mercadería, efectivo y crédito. */
  @Mutation(() => SuccessResponse)
  async cancelSale(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CancelSaleInput,
  ): Promise<SuccessResponse> {
    const anulada = await this.checkout.cancelSale(scope, user.id, input);
    return { status: 'ok', uuid: anulada, message: 'Venta anulada' };
  }

  /**
   * Devuelve mercadería de una venta ya cobrada, entera o en parte.
   *
   * Distinto de `cancelSale`, y por eso son dos mutaciones: anular deshace la
   * venta del turno en curso como si no hubiera pasado; devolver es un hecho
   * nuevo sobre una venta que sigue existiendo, con su nota de crédito. La
   * primera solo sirve el mismo día; esta, cuando el cliente vuelve el jueves.
   *
   * Lleva `TenantGuard` y no `StoreOwnerGuard` por lo mismo que cobrar: quien
   * atiende el mostrador es quien recibe la devolución, y el dueño no está la
   * mitad del día.
   */
  @Mutation(() => SuccessResponse)
  createSaleReturn(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreateSaleReturnInput,
  ): Promise<SuccessResponse> {
    return this.returns.create(scope, user.id, input);
  }
}
