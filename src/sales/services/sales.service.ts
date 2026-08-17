import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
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
 *
 * Cada consulta recibe un TenantScope ya verificado por TenantGuard y solo
 * tiene que aplicarlo: el `storeUuid` del cliente ya viene resuelto dentro de
 * `effectiveStoreIds`, así que el servicio no vuelve a leerlo.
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
  async findAll(scope: TenantScope, args: FetchSalesArgs) {
    const { page, take, search, status, customerUuid } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera.
    const baseWhere: FindOptionsWhere<Sale> = {
      storeId: In(scope.effectiveStoreIds),
    };
    if (status) baseWhere.status = status;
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

  /**
   * Obtiene una venta por su uuid con sus relaciones directas.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así una
   * venta de otra tienda devuelve "no encontrada" en lugar de revelar que
   * existe pero no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<Sale> {
    const sale = await this.saleRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: {
        customer: true,
        store: true,
        storeBranch: true,
        priceList: true,
        // La variante de cada línea hace falta para retomar una venta pausada:
        // sin su uuid, el carrito no puede volver a armarse.
        items: { productVariant: true },
      },
    });
    if (!sale) {
      throw new NotFoundException(`Venta ${uuid} no encontrada`);
    }
    return sale;
  }

  /** Listado paginado de órdenes de venta con búsqueda y filtros opcionales. */
  async findAllOrders(scope: TenantScope, args: FetchSalesOrdersArgs) {
    const { page, take, search, status, customerUuid } = args;
    const skip = (page - 1) * take;

    // El alcance va primero: los demás filtros acotan dentro de él.
    const baseWhere: FindOptionsWhere<SalesOrder> = {
      storeId: In(scope.effectiveStoreIds),
    };
    if (status) baseWhere.status = status;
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

  /**
   * Obtiene una orden de venta por su uuid con sus relaciones directas.
   *
   * El alcance va dentro del `where` para que una orden de otra tienda
   * responda "no encontrada" en vez de delatar que existe.
   */
  async findOneOrder(scope: TenantScope, uuid: string): Promise<SalesOrder> {
    const order = await this.salesOrderRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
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
  async findAllQuotes(scope: TenantScope, args: FetchSalesQuotesArgs) {
    const { page, take, search, status, customerUuid } = args;
    const skip = (page - 1) * take;

    // El alcance va primero: los demás filtros acotan dentro de él.
    const baseWhere: FindOptionsWhere<SalesQuote> = {
      storeId: In(scope.effectiveStoreIds),
    };
    if (status) baseWhere.status = status;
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

  /**
   * Obtiene una cotización por su uuid con sus relaciones directas.
   *
   * El alcance va dentro del `where` para que una cotización de otra tienda
   * responda "no encontrada" en vez de delatar que existe.
   */
  async findOneQuote(scope: TenantScope, uuid: string): Promise<SalesQuote> {
    const quote = await this.salesQuoteRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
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

  /** Listado simple de métodos de pago del alcance. */
  async findAllPaymentMethods(scope: TenantScope): Promise<PaymentMethod[]> {
    return this.paymentMethodRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { name: 'ASC' },
    });
  }
}
