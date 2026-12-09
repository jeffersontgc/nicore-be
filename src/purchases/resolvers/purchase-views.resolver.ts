import { BadRequestException, UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { isUUID } from 'class-validator';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import {
  PayableRow,
  PurchaseInvoicesView,
  PurchaseLineRow,
  PurchaseOrdersView,
  PurchasePaymentRow,
  PurchaseReceiptsView,
  PurchaseReturnsView,
  VariantTaxDefault,
} from '../models/purchase-views';
import {
  FetchInvoicesViewArgs,
  FetchOrdersViewArgs,
  FetchPurchaseViewArgs,
  FetchReceiptsViewArgs,
} from '../dto/fetch-purchase-views.args';
import {
  CreatePurchaseInvoiceInput,
  CreatePurchaseOrderInput,
  CreatePurchaseReturnInput,
  PayPurchaseInput,
  ReceivePurchaseInput,
} from '../dto/purchase.input';
import { PurchaseBillingService } from '../services/purchase-billing.service';
import { PurchaseOrdersService } from '../services/purchase-orders.service';
import { PurchaseViewsService } from '../services/purchase-views.service';

const MAX_VARIANTS_PER_TAX_DEFAULTS_QUERY = 200;

/**
 * Las pantallas de compras.
 *
 * **Las consultas las ve cualquiera de la tienda**: saber qué se pidió y cuándo
 * llega es trabajo de quien atiende la bodega, no solo del dueño.
 *
 * **Casi todas las escrituras son del dueño**, con dos excepciones que vienen de
 * cómo se trabaja de verdad:
 *
 * - **Recibir mercadería** lo hace quien está en la bodega cuando llega la
 *   camioneta. Esperar al dueño deja la entrada sin registrar toda la tarde, y
 *   entonces el inventario miente hasta el día siguiente.
 * - **Pedir** también: armar la lista de lo que falta es trabajo del mostrador.
 *   El pedido no compromete plata; la factura sí, y esa es del dueño.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard)
export class PurchaseViewsResolver {
  constructor(
    private readonly views: PurchaseViewsService,
    private readonly orders: PurchaseOrdersService,
    private readonly billing: PurchaseBillingService,
  ) {}

  // ─── Consultas ────────────────────────────────────────────────────────────

  @Query(() => PurchaseOrdersView, { name: 'purchaseOrdersView' })
  purchaseOrdersView(
    @Tenant() scope: TenantScope,
    @Args() args: FetchOrdersViewArgs,
  ): Promise<PurchaseOrdersView> {
    return this.views.findOrders(scope, args);
  }

  @Query(() => PurchaseReceiptsView, { name: 'purchaseReceipts' })
  purchaseReceipts(
    @Tenant() scope: TenantScope,
    @Args() args: FetchReceiptsViewArgs,
  ): Promise<PurchaseReceiptsView> {
    return this.views.findReceipts(scope, args);
  }

  @Query(() => PurchaseInvoicesView, { name: 'purchaseInvoices' })
  purchaseInvoices(
    @Tenant() scope: TenantScope,
    @Args() args: FetchInvoicesViewArgs,
  ): Promise<PurchaseInvoicesView> {
    return this.views.findInvoices(scope, args);
  }

  @Query(() => PurchaseReturnsView, { name: 'purchaseReturns' })
  purchaseReturns(
    @Tenant() scope: TenantScope,
    @Args() args: FetchPurchaseViewArgs,
  ): Promise<PurchaseReturnsView> {
    return this.views.findReturns(scope, args);
  }

  /**
   * Impuestos activos de cada variante, para precargar la línea de la factura
   * (el usuario puede cambiarlos línea por línea).
   */
  @Query(() => [VariantTaxDefault], { name: 'variantTaxDefaults' })
  variantTaxDefaults(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('variantUuids', { type: () => [String] }) variantUuids: string[],
  ): Promise<VariantTaxDefault[]> {
    if (
      variantUuids.length > MAX_VARIANTS_PER_TAX_DEFAULTS_QUERY ||
      !variantUuids.every((uuid) => isUUID(uuid))
    ) {
      throw new BadRequestException(
        `Se aceptan hasta ${MAX_VARIANTS_PER_TAX_DEFAULTS_QUERY} variantes, todas con uuid válido.`,
      );
    }
    return this.views.findVariantTaxDefaults(scope, variantUuids);
  }

  /** Lo que hay que pagar, agrupado por proveedor. */
  @Query(() => [PayableRow], { name: 'purchasePayables' })
  purchasePayables(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
  ): Promise<PayableRow[]> {
    return this.views.findPayables(scope);
  }

  @Query(() => [PurchaseLineRow], { name: 'purchaseOrderLines' })
  purchaseOrderLines(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<PurchaseLineRow[]> {
    return this.views.findOrderLines(scope, uuid);
  }

  @Query(() => [PurchaseLineRow], { name: 'purchaseReceiptLines' })
  purchaseReceiptLines(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<PurchaseLineRow[]> {
    return this.views.findReceiptLines(scope, uuid);
  }

  @Query(() => [PurchaseLineRow], { name: 'purchaseInvoiceLines' })
  purchaseInvoiceLines(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<PurchaseLineRow[]> {
    return this.views.findInvoiceLines(scope, uuid);
  }

  @Query(() => [PurchaseLineRow], { name: 'purchaseReturnLines' })
  purchaseReturnLines(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<PurchaseLineRow[]> {
    return this.views.findReturnLines(scope, uuid);
  }

  @Query(() => [PurchasePaymentRow], { name: 'purchaseInvoicePayments' })
  purchaseInvoicePayments(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<PurchasePaymentRow[]> {
    return this.views.findInvoicePayments(scope, uuid);
  }

  // ─── Pedido ───────────────────────────────────────────────────────────────

  /** Arma el pedido. No compromete plata, así que no es solo del dueño. */
  @Mutation(() => SuccessResponse)
  createPurchaseOrder(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreatePurchaseOrderInput,
  ): Promise<SuccessResponse> {
    return this.orders.createOrder(scope, user.id, input);
  }

  @Mutation(() => SuccessResponse)
  sendPurchaseOrder(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.orders.sendOrder(scope, uuid);
  }

  @Mutation(() => SuccessResponse)
  confirmPurchaseOrder(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.orders.confirmOrder(scope, user.id, uuid);
  }

  @Mutation(() => SuccessResponse)
  closePurchaseOrder(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.orders.closeOrder(scope, uuid);
  }

  @Mutation(() => SuccessResponse)
  cancelPurchaseOrder(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('reason', { type: () => String }) reason: string,
  ): Promise<SuccessResponse> {
    return this.orders.cancelOrder(scope, uuid, reason);
  }

  // ─── Recepción ────────────────────────────────────────────────────────────

  /** Recibe mercadería. Lo hace quien está en la bodega, no solo el dueño. */
  @Mutation(() => SuccessResponse)
  receivePurchase(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: ReceivePurchaseInput,
  ): Promise<SuccessResponse> {
    return this.orders.receive(scope, user.id, input);
  }

  // ─── Factura, pago y devolución ───────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  createPurchaseInvoice(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreatePurchaseInvoiceInput,
  ): Promise<SuccessResponse> {
    return this.billing.createInvoice(scope, user.id, input);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  payPurchaseInvoice(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: PayPurchaseInput,
  ): Promise<SuccessResponse> {
    return this.billing.pay(scope, user.id, input);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  cancelPurchaseInvoice(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('reason', { type: () => String }) reason: string,
  ): Promise<SuccessResponse> {
    return this.billing.cancelInvoice(scope, user.id, uuid, reason);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  createPurchaseReturn(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreatePurchaseReturnInput,
  ): Promise<SuccessResponse> {
    return this.billing.createReturn(scope, user.id, input);
  }
}
