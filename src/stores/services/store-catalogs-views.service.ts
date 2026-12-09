import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { PaymentMethodType, TaxClassification } from '../../utils/enums';
import {
  CatalogPaymentMethodRow,
  CatalogPriceListRow,
  StoreCatalogsView,
  CatalogTaxRow,
} from '../models/store-catalogs-view';

type Row = Record<string, string | boolean | null>;

const flag = (value: string | boolean | null): boolean =>
  value === true || value === 't';

const int = (value: string | boolean | null): number =>
  typeof value === 'string' ? Number(value) : 0;

const str = (value: string | boolean | null): string =>
  typeof value === 'string' ? value : '';

/**
 * Los tres catálogos de la tienda, en una consulta.
 *
 * Van juntos porque se ven juntos: la pantalla de configuración los enseña en
 * tres pestañas y pedirlos por separado obligaría a decidir qué hacer cuando
 * una de las tres respuestas falla y las otras dos llegan.
 *
 * Cada fila trae **cuánto se usa**. Es lo que contesta la pregunta difícil de
 * esta pantalla —si retirar algo rompe lo que ya hay— y sin ese número el dueño
 * solo puede adivinar.
 */
@Injectable()
export class StoreCatalogsViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async find(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<StoreCatalogsView> {
    const storeId = this.singleStoreId(scope);

    const [tienda] = await this.dataSource.query<Row[]>(
      `SELECT coalesce(cfg.tax_enabled, false) AS tax_enabled
         FROM stores s
         LEFT JOIN store_settings cfg ON cfg.store_id = s.id
        WHERE s.id = $1 AND s.uuid = $2::uuid`,
      [storeId, storeUuid],
    );
    if (!tienda) throw new BadRequestException('Esa tienda no existe.');

    const [taxes, priceLists, paymentMethods] = await Promise.all([
      this.taxes(storeId),
      this.priceLists(storeId),
      this.paymentMethods(storeId),
    ]);

    return {
      taxes,
      priceLists,
      paymentMethods,
      taxEnabled: flag(tienda.tax_enabled),
    };
  }

  private async taxes(storeId: number): Promise<CatalogTaxRow[]> {
    const rows = await this.dataSource.query<Row[]>(
      `
      SELECT t.uuid::text AS uuid, t.name, t.code,
             t.rate::text AS rate, t.classification::text AS classification,
             t.is_inclusive, t.is_active,
             (cfg.default_tax_id = t.id) AS is_default,
             (SELECT count(*) FROM product_variant_taxes pvt
               WHERE pvt.tax_id = t.id)::text AS variant_count,
             -- Por las líneas ya vendidas y no por las ventas: es el número que
             -- dice si retirarlo deja huérfano algo que ya se cobró.
             (SELECT count(*) FROM sale_item_taxes sit
               WHERE sit.tax_id = t.id)::text AS sold_line_count
        FROM taxes t
        LEFT JOIN store_settings cfg ON cfg.store_id = t.store_id
       WHERE t.store_id = $1
       -- Lo que está en uso primero: es lo que se viene a mirar.
       ORDER BY t.is_active DESC, t.name ASC`,
      [storeId],
    );

    return rows.map((row) => ({
      uuid: str(row.uuid),
      name: str(row.name),
      code: str(row.code),
      rate: Number(str(row.rate) || 0),
      classification: str(row.classification) as TaxClassification,
      isInclusive: flag(row.is_inclusive),
      isActive: flag(row.is_active),
      isDefault: flag(row.is_default),
      variantCount: int(row.variant_count),
      soldLineCount: int(row.sold_line_count),
    }));
  }

  private async priceLists(storeId: number): Promise<CatalogPriceListRow[]> {
    const rows = await this.dataSource.query<Row[]>(
      `
      SELECT pl.uuid::text AS uuid, pl.name, pl.code, pl.currency_code,
             pl.is_default, pl.is_active,
             (SELECT count(*) FROM price_list_items pli
               WHERE pli.price_list_id = pl.id)::text AS item_count,
             (SELECT count(*) FROM customers c
               WHERE c.price_list_id = pl.id AND c.deleted_at IS NULL)::text
               AS customer_count,
             (SELECT count(*) FROM sales v
               WHERE v.price_list_id = pl.id AND v.status <> 'DRAFT')::text
               AS sale_count
        FROM price_lists pl
       WHERE pl.store_id = $1
       ORDER BY pl.is_default DESC, pl.is_active DESC, pl.name ASC`,
      [storeId],
    );

    return rows.map((row) => ({
      uuid: str(row.uuid),
      name: str(row.name),
      code: str(row.code) || undefined,
      currencyCode: str(row.currency_code),
      isDefault: flag(row.is_default),
      isActive: flag(row.is_active),
      itemCount: int(row.item_count),
      customerCount: int(row.customer_count),
      saleCount: int(row.sale_count),
    }));
  }

  private async paymentMethods(
    storeId: number,
  ): Promise<CatalogPaymentMethodRow[]> {
    const rows = await this.dataSource.query<Row[]>(
      `
      SELECT pm.uuid::text AS uuid, pm.name, pm.code, pm.type::text AS type,
             pm.requires_reference, pm.allows_change, pm.is_active,
             (cfg.default_payment_method_id = pm.id) AS is_default,
             -- Los cobros de venta, que son los que importan para decidir si se
             -- retira. Compras y gastos van por su lado y casi nunca cambian la
             -- respuesta.
             (SELECT count(*) FROM sale_payments sp
               WHERE sp.payment_method_id = pm.id)::text AS payment_count
        FROM payment_methods pm
        LEFT JOIN store_settings cfg ON cfg.store_id = pm.store_id
       WHERE pm.store_id = $1
       ORDER BY pm.is_active DESC,
                -- El efectivo primero: es con lo que más se cobra en el
                -- mostrador y lo que primero se busca.
                (pm.type = 'CASH') DESC,
                pm.name ASC`,
      [storeId],
    );

    return rows.map((row) => ({
      uuid: str(row.uuid),
      name: str(row.name),
      code: str(row.code),
      type: str(row.type) as PaymentMethodType,
      requiresReference: flag(row.requires_reference),
      allowsChange: flag(row.allows_change),
      isActive: flag(row.is_active),
      isDefault: flag(row.is_default),
      paymentCount: int(row.payment_count),
    }));
  }

  private singleStoreId(scope: TenantScope): number {
    const [storeId] = scope.effectiveStoreIds;
    if (!storeId || scope.effectiveStoreIds.length > 1) {
      throw new BadRequestException('Elegí una tienda para ver sus catálogos.');
    }
    return storeId;
  }
}
