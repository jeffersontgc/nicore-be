import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchSalesArgs } from '../dto/fetch-sales.args';
import { FetchSalesOrdersArgs } from '../dto/fetch-sales-orders.args';
import { FetchSalesQuotesArgs } from '../dto/fetch-sales-quotes.args';
import { PaymentMethod } from '../entities/payment-method.entity';
import { Sale } from '../entities/sale.entity';
import { SalesOrder } from '../entities/sales-order.entity';
import { SalesQuote } from '../entities/sales-quote.entity';
import {
  SalesOrdersPaginated,
  SalesPaginated,
  SalesQuotesPaginated,
} from '../models/sales';
import { PosInvoicing, SaleDocument } from '../models/sale-document';
import { SaleDocumentsService } from '../services/sale-documents.service';
import { SalesService } from '../services/sales.service';

/**
 * Resolver de ventas.
 * Solo queries de lectura; el identificador público siempre es uuid.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => Sale)
@UseGuards(GqlAuthGuard, TenantGuard)
export class SalesResolver {
  constructor(
    private readonly salesService: SalesService,
    private readonly saleDocuments: SaleDocumentsService,
  ) {}

  /**
   * Si la sucursal puede ofrecer factura en el POS. Sin `StoreOwnerGuard`: la
   * consulta el vendedor.
   */
  @Query(() => PosInvoicing, { name: 'posInvoicing' })
  posInvoicing(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('branchUuid', { type: () => String }) branchUuid: string,
  ): Promise<PosInvoicing> {
    return this.saleDocuments.findPosInvoicing(scope, branchUuid);
  }

  /** Contenido fiscal de una venta, para imprimir y reimprimir. */
  @Query(() => SaleDocument, { name: 'saleDocument' })
  saleDocument(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SaleDocument> {
    return this.saleDocuments.find(scope, uuid);
  }

  /** Listado paginado de ventas. */
  @Query(() => SalesPaginated, { name: 'sales' })
  sales(
    @Tenant() scope: TenantScope,
    @Args() args: FetchSalesArgs,
  ): Promise<SalesPaginated> {
    return this.salesService.findAll(scope, args);
  }

  /** Obtiene una venta por uuid. */
  @Query(() => Sale, { name: 'sale' })
  sale(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<Sale> {
    return this.salesService.findOne(scope, uuid);
  }

  /** Listado paginado de órdenes de venta. */
  @Query(() => SalesOrdersPaginated, { name: 'salesOrders' })
  salesOrders(
    @Tenant() scope: TenantScope,
    @Args() args: FetchSalesOrdersArgs,
  ): Promise<SalesOrdersPaginated> {
    return this.salesService.findAllOrders(scope, args);
  }

  /** Obtiene una orden de venta por uuid. */
  @Query(() => SalesOrder, { name: 'salesOrder' })
  salesOrder(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<SalesOrder> {
    return this.salesService.findOneOrder(scope, uuid);
  }

  /** Listado paginado de cotizaciones de venta. */
  @Query(() => SalesQuotesPaginated, { name: 'salesQuotes' })
  salesQuotes(
    @Tenant() scope: TenantScope,
    @Args() args: FetchSalesQuotesArgs,
  ): Promise<SalesQuotesPaginated> {
    return this.salesService.findAllQuotes(scope, args);
  }

  /** Obtiene una cotización de venta por uuid. */
  @Query(() => SalesQuote, { name: 'salesQuote' })
  salesQuote(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<SalesQuote> {
    return this.salesService.findOneQuote(scope, uuid);
  }

  /**
   * Listado de métodos de pago (opcionalmente por tienda).
   *
   * El argumento `storeUuid` se mantiene en el esquema porque es lo que lee
   * TenantGuard para acotar el alcance; el servicio ya no lo necesita, así que
   * aquí solo existe para el esquema.
   */
  @Query(() => [PaymentMethod], { name: 'paymentMethods' })
  paymentMethods(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { nullable: true }) _storeUuid?: string,
  ): Promise<PaymentMethod[]> {
    return this.salesService.findAllPaymentMethods(scope);
  }
}
