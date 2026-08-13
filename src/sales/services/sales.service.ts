import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { FetchSalesArgs } from '../dto/fetch-sales.args';
import { FetchSalesOrdersArgs } from '../dto/fetch-sales-orders.args';
import { FetchSalesQuotesArgs } from '../dto/fetch-sales-quotes.args';
import { PaymentMethod } from '../entities/payment-method.entity';
import { Sale } from '../entities/sale.entity';
import { SalesOrder } from '../entities/sales-order.entity';
import { SalesQuote } from '../entities/sales-quote.entity';

/**
 * Servicio de ventas.
 * Solo expone consultas básicas de ventas, órdenes, cotizaciones
 * y métodos de pago (sin mutaciones ni lógica de negocio por ahora).
 */
@Injectable()
export class SalesService {
  constructor(
    @InjectRepository(Sale)
    private readonly saleRepo: Repository<Sale>,
    @InjectRepository(SalesOrder)
    private readonly salesOrderRepo: Repository<SalesOrder>,
    @InjectRepository(SalesQuote)
    private readonly salesQuoteRepo: Repository<SalesQuote>,
    @InjectRepository(PaymentMethod)
    private readonly paymentMethodRepo: Repository<PaymentMethod>,
  ) {}

  /** Listado paginado de ventas con búsqueda y filtros opcionales. */
  async findAll(args: FetchSalesArgs) {
    const { page, take, search, status, storeUuid, customerUuid } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<Sale> = {};
    if (status) baseWhere.status = status;
    if (storeUuid) baseWhere.store = { uuid: storeUuid };
    if (customerUuid) baseWhere.customer = { uuid: customerUuid };

    const where = search
      ? [
          { ...baseWhere, saleNumber: ILike(`%${search}%`) },
          { ...baseWhere, customerName: ILike(`%${search}%`) },
        ]
      : baseWhere;

    const [data, total] = await this.saleRepo.findAndCount({
      where,
      relations: { customer: true, store: true, storeBranch: true },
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

  /** Obtiene una venta por su uuid con sus relaciones directas. */
  async findOne(uuid: string): Promise<Sale> {
    const sale = await this.saleRepo.findOne({
      where: { uuid },
      relations: {
        customer: true,
        store: true,
        storeBranch: true,
        priceList: true,
        items: true,
      },
    });
    if (!sale) {
      throw new NotFoundException(`Venta ${uuid} no encontrada`);
    }
    return sale;
  }

  /** Listado paginado de órdenes de venta con búsqueda y filtros opcionales. */
  async findAllOrders(args: FetchSalesOrdersArgs) {
    const { page, take, search, status, storeUuid, customerUuid } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<SalesOrder> = {};
    if (status) baseWhere.status = status;
    if (storeUuid) baseWhere.store = { uuid: storeUuid };
    if (customerUuid) baseWhere.customer = { uuid: customerUuid };

    const where = search
      ? [{ ...baseWhere, orderNumber: ILike(`%${search}%`) }]
      : baseWhere;

    const [data, total] = await this.salesOrderRepo.findAndCount({
      where,
      relations: { customer: true, store: true, storeBranch: true },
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

  /** Obtiene una orden de venta por su uuid con sus relaciones directas. */
  async findOneOrder(uuid: string): Promise<SalesOrder> {
    const order = await this.salesOrderRepo.findOne({
      where: { uuid },
      relations: {
        customer: true,
        store: true,
        storeBranch: true,
        priceList: true,
        quote: true,
        items: true,
      },
    });
    if (!order) {
      throw new NotFoundException(`Orden de venta ${uuid} no encontrada`);
    }
    return order;
  }

  /** Listado paginado de cotizaciones con búsqueda y filtros opcionales. */
  async findAllQuotes(args: FetchSalesQuotesArgs) {
    const { page, take, search, status, storeUuid, customerUuid } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<SalesQuote> = {};
    if (status) baseWhere.status = status;
    if (storeUuid) baseWhere.store = { uuid: storeUuid };
    if (customerUuid) baseWhere.customer = { uuid: customerUuid };

    const where = search
      ? [{ ...baseWhere, quoteNumber: ILike(`%${search}%`) }]
      : baseWhere;

    const [data, total] = await this.salesQuoteRepo.findAndCount({
      where,
      relations: { customer: true, store: true, storeBranch: true },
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

  /** Obtiene una cotización por su uuid con sus relaciones directas. */
  async findOneQuote(uuid: string): Promise<SalesQuote> {
    const quote = await this.salesQuoteRepo.findOne({
      where: { uuid },
      relations: {
        customer: true,
        store: true,
        storeBranch: true,
        priceList: true,
        items: true,
      },
    });
    if (!quote) {
      throw new NotFoundException(`Cotización ${uuid} no encontrada`);
    }
    return quote;
  }

  /** Listado simple de métodos de pago (filtrable por tienda). */
  async findAllPaymentMethods(storeUuid?: string): Promise<PaymentMethod[]> {
    return this.paymentMethodRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      order: { name: 'ASC' },
    });
  }
}
