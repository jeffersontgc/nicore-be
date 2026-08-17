import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';

import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  StoreCreditReportArgs,
  StoreInventoryReportArgs,
  StoreReportArgs,
  StoreReportTopArgs,
  StoreSalesTrendArgs,
} from '../dto/store-reports.args';
import {
  StoreCashReport,
  StoreCreditReport,
  StoreExpensesReport,
  StoreInventoryReport,
  StoreProductPerformance,
  StoreReportSummary,
  StoreSalesBreakdown,
  StoreSalesTrend,
} from '../models/store-reports';
import { StoreReportsService } from '../services/store-reports.service';

/**
 * Reportes de la tienda. Solo el dueño.
 *
 * `StoreOwnerGuard` además de `TenantGuard`: pertenecer a la tienda no basta
 * para ver la utilidad del negocio, quién vendió cuánto o a quién se le debe.
 * Eso es del dueño, no del vendedor que atiende el mostrador. Ver
 * docs/sales-history.md.
 *
 * Está partido en ocho consultas y no en una sola por lo mismo que el panel del
 * console: abrir la pantalla no tiene por qué traer el ranking de productos, el
 * arqueo de todos los turnos y la lista de deudores. Cada sección se pide
 * cuando se abre.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
export class StoreReportsResolver {
  constructor(private readonly service: StoreReportsService) {}

  /** Portada: vendido, cobrado, fiado, utilidad, gastos y la serie del día. */
  @Query(() => StoreReportSummary, { name: 'storeReportSummary' })
  summary(
    @Tenant() scope: TenantScope,
    @Args() args: StoreReportArgs,
  ): Promise<StoreReportSummary> {
    return this.service.summary(scope, args);
  }

  /** La misma venta cortada por forma de pago, sucursal, persona, hora y día. */
  @Query(() => StoreSalesBreakdown, { name: 'storeSalesBreakdown' })
  breakdown(
    @Tenant() scope: TenantScope,
    @Args() args: StoreReportArgs,
  ): Promise<StoreSalesBreakdown> {
    return this.service.breakdown(scope, args);
  }

  /** Qué se vendió: lo que más factura, lo que más sale y lo que más deja. */
  @Query(() => StoreProductPerformance, { name: 'storeProductPerformance' })
  products(
    @Tenant() scope: TenantScope,
    @Args() args: StoreReportTopArgs,
  ): Promise<StoreProductPerformance> {
    return this.service.products(scope, args);
  }

  /** Existencias de hoy: valor, stock bajo y lo que no rota. */
  @Query(() => StoreInventoryReport, { name: 'storeInventoryReport' })
  inventory(
    @Tenant() scope: TenantScope,
    @Args() args: StoreInventoryReportArgs,
  ): Promise<StoreInventoryReport> {
    return this.service.inventory(scope, args);
  }

  /** Fiado: saldo, mora por antigüedad y quién debe más. */
  @Query(() => StoreCreditReport, { name: 'storeCreditReport' })
  credit(
    @Tenant() scope: TenantScope,
    @Args() args: StoreCreditReportArgs,
  ): Promise<StoreCreditReport> {
    return this.service.credit(scope, args);
  }

  /** Arqueos del período, con la diferencia de cada turno y de cada cajero. */
  @Query(() => StoreCashReport, { name: 'storeCashReport' })
  cash(
    @Tenant() scope: TenantScope,
    @Args() args: StoreReportArgs,
  ): Promise<StoreCashReport> {
    return this.service.cash(scope, args);
  }

  /** Salidas: gastos por categoría y compras por proveedor, contados aparte. */
  @Query(() => StoreExpensesReport, { name: 'storeExpensesReport' })
  expenses(
    @Tenant() scope: TenantScope,
    @Args() args: StoreReportTopArgs,
  ): Promise<StoreExpensesReport> {
    return this.service.expenses(scope, args);
  }

  /** Evolución mensual del negocio, sin meses ausentes. */
  @Query(() => StoreSalesTrend, { name: 'storeSalesTrend' })
  trend(
    @Tenant() scope: TenantScope,
    @Args() args: StoreSalesTrendArgs,
  ): Promise<StoreSalesTrend> {
    return this.service.trend(scope, args);
  }
}
