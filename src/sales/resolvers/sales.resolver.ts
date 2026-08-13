import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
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
import { SalesService } from '../services/sales.service';

/**
 * Resolver de ventas.
 * Solo queries de lectura; el identificador público siempre es uuid.
 */
@Resolver(() => Sale)
export class SalesResolver {
  constructor(private readonly salesService: SalesService) {}

  /** Listado paginado de ventas. */
  @UseGuards(GqlAuthGuard)
  @Query(() => SalesPaginated, { name: 'sales' })
  sales(@Args() args: FetchSalesArgs): Promise<SalesPaginated> {
    return this.salesService.findAll(args);
  }

  /** Obtiene una venta por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => Sale, { name: 'sale' })
  sale(@Args('uuid') uuid: string): Promise<Sale> {
    return this.salesService.findOne(uuid);
  }

  /** Listado paginado de órdenes de venta. */
  @UseGuards(GqlAuthGuard)
  @Query(() => SalesOrdersPaginated, { name: 'salesOrders' })
  salesOrders(
    @Args() args: FetchSalesOrdersArgs,
  ): Promise<SalesOrdersPaginated> {
    return this.salesService.findAllOrders(args);
  }

  /** Obtiene una orden de venta por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => SalesOrder, { name: 'salesOrder' })
  salesOrder(@Args('uuid') uuid: string): Promise<SalesOrder> {
    return this.salesService.findOneOrder(uuid);
  }

  /** Listado paginado de cotizaciones de venta. */
  @UseGuards(GqlAuthGuard)
  @Query(() => SalesQuotesPaginated, { name: 'salesQuotes' })
  salesQuotes(
    @Args() args: FetchSalesQuotesArgs,
  ): Promise<SalesQuotesPaginated> {
    return this.salesService.findAllQuotes(args);
  }

  /** Obtiene una cotización de venta por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => SalesQuote, { name: 'salesQuote' })
  salesQuote(@Args('uuid') uuid: string): Promise<SalesQuote> {
    return this.salesService.findOneQuote(uuid);
  }

  /** Listado de métodos de pago (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [PaymentMethod], { name: 'paymentMethods' })
  paymentMethods(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<PaymentMethod[]> {
    return this.salesService.findAllPaymentMethods(storeUuid);
  }
}
