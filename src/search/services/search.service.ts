import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { SearchHit, SearchKind, SearchResults } from '../models/search';

interface Row {
  kind: string;
  uuid: string;
  label: string;
  detail: string | null;
  extra: string | null;
  href: string;
  rank: string;
}

/**
 * La búsqueda global: lo que contesta a `Ctrl + K`.
 *
 * ─── Un viaje, no once ──────────────────────────────────────────────────────
 *
 * Se busca en once sitios a la vez y se resuelve con **una sola consulta**
 * `UNION ALL`, cada rama con su propio `LIMIT` y su propio índice. La
 * alternativa —once consultas en paralelo— parece igual de rápida y no lo es:
 * son once idas y vueltas por cada tecla que alguien pulsa, y en una tableta
 * detrás de un router de pulpería eso se nota.
 *
 * Cada rama va envuelta en su subconsulta con `LIMIT` para que Postgres pueda
 * cortar temprano usando el índice, en vez de materializar todo y ordenar al
 * final.
 *
 * ─── Cómo se ordena ─────────────────────────────────────────────────────────
 *
 * Con un rango calculado en SQL: **igual** vale 100, **empieza por** 70,
 * **contiene** 40. Sin eso, buscar «274» devuelve la venta V-000274 en el
 * puesto nueve, detrás de ocho asientos que llevan 274 en medio del texto.
 *
 * ─── El alcance ─────────────────────────────────────────────────────────────
 *
 * Todas las ramas filtran por `store_id` contra el alcance del token, en el
 * `where` y no después. Una búsqueda global es exactamente donde una fuga de
 * inquilino pasaría desapercibida: nadie mira si entre veinte resultados se
 * coló uno de otra tienda.
 *
 * Ver docs/global-search.md.
 */
@Injectable()
export class SearchService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async search(
    scope: TenantScope,
    term: string,
    limitPerKind = 5,
  ): Promise<SearchResults> {
    const text = term.trim();

    /*
     * Dos caracteres es el mínimo.
     *
     * Con uno, los trigramas no discriminan nada —cualquier índice degenera en
     * leer la tabla— y el resultado son doscientas filas que no ayudan. La
     * pantalla no debería ni llegar a llamar, pero el servidor no se fía.
     */
    if (text.length < 2) return { hits: [], tookMs: 0 };

    const storeIds = scope.effectiveStoreIds;
    if (storeIds.length === 0) {
      throw new BadRequestException('No hay ninguna tienda en esta sesión.');
    }

    const take = Math.min(Math.max(limitPerKind, 1), 10);
    const pattern = `%${text}%`;
    const prefix = `${text}%`;

    const startedAt = Date.now();
    const rows: Row[] = await this.dataSource.query(this.sql(take), [
      storeIds,
      text,
      pattern,
      prefix,
    ]);

    return {
      hits: rows.map((row): SearchHit => ({
        kind: row.kind as SearchKind,
        uuid: row.uuid,
        label: row.label,
        detail: row.detail,
        extra: row.extra,
        href: row.href,
        rank: Number(row.rank),
      })),
      tookMs: Date.now() - startedAt,
    };
  }

  /**
   * El SQL, en un sitio.
   *
   * `$1` son las tiendas del alcance, `$2` el texto tal cual (para el «igual»),
   * `$3` el patrón `%texto%` y `$4` el prefijo `texto%`.
   *
   * El rango se calcula igual en todas las ramas —una función escrita a mano en
   * cada `CASE`— y no en una función de Postgres a propósito: una función
   * `plpgsql` en el `ORDER BY` impide que el planificador use los índices de
   * los que depende todo esto.
   */
  private sql(take: number): string {
    /** El mismo cálculo de rango, para no repetirlo doce veces. */
    const rankOf = (column: string): string => `
      CASE
        WHEN lower(${column}) = lower($2) THEN 100
        WHEN ${column} ILIKE $4 THEN 70
        ELSE 40
      END`;

    const branch = (body: string): string => `(${body} LIMIT ${take})`;

    return `
      ${branch(`
        SELECT 'PRODUCT' AS kind, pv.uuid::text AS uuid,
               p.name || CASE WHEN pv.name IS NOT NULL AND pv.name <> p.name
                              THEN ' · ' || pv.name ELSE '' END AS label,
               coalesce('SKU ' || pv.sku, 'Sin SKU') AS detail,
               to_char(pv.base_price, 'FM999G999G999D00') AS extra,
               '/catalogo/' || p.uuid::text AS href,
               ${rankOf('p.name')} AS rank
          FROM product_variants pv
          JOIN products p ON p.id = pv.product_id
         WHERE p.store_id = ANY($1) AND p.deleted_at IS NULL
           AND (p.name ILIKE $3 OR pv.name ILIKE $3 OR pv.sku ILIKE $3)
         ORDER BY rank DESC, p.name`)}

      UNION ALL
      ${branch(`
        SELECT 'PRODUCT' AS kind, pv.uuid::text AS uuid,
               p.name AS label,
               'Código ' || b.barcode AS detail,
               to_char(pv.base_price, 'FM999G999G999D00') AS extra,
               '/catalogo/' || p.uuid::text AS href,
               ${rankOf('b.barcode')} AS rank
          FROM product_barcodes b
          JOIN product_variants pv ON pv.id = b.product_variant_id
          JOIN products p ON p.id = pv.product_id
         WHERE b.store_id = ANY($1) AND p.deleted_at IS NULL
           AND b.barcode ILIKE $3
         ORDER BY rank DESC`)}

      UNION ALL
      ${branch(`
        SELECT 'CUSTOMER' AS kind, c.uuid::text AS uuid,
               btrim(coalesce(c.business_name,
                              coalesce(c.firstname, '') || ' ' ||
                              coalesce(c.lastname, ''))) AS label,
               coalesce(c.phone, c.identity_document, 'Sin teléfono') AS detail,
               NULL AS extra,
               '/clientes/' || c.uuid::text AS href,
               ${rankOf(`coalesce(c.business_name, coalesce(c.firstname, '') || ' ' || coalesce(c.lastname, ''))`)} AS rank
          FROM customers c
         WHERE c.store_id = ANY($1) AND c.deleted_at IS NULL
           AND ((coalesce(c.business_name, '') || ' ' ||
                 coalesce(c.firstname, '') || ' ' ||
                 coalesce(c.lastname, '')) ILIKE $3
                OR c.phone ILIKE $3 OR c.identity_document ILIKE $3)
         ORDER BY rank DESC`)}

      UNION ALL
      ${branch(`
        SELECT 'SALE' AS kind, s.uuid::text AS uuid,
               s.sale_number AS label,
               coalesce(s.customer_name, 'Consumidor final') || ' · ' ||
               to_char(s.created_at, 'DD/MM/YYYY') AS detail,
               to_char(s.total, 'FM999G999G999D00') AS extra,
               '/reportes/ventas/' || s.uuid::text AS href,
               ${rankOf('s.sale_number')} AS rank
          FROM sales s
         WHERE s.store_id = ANY($1)
           /* Las pausadas son borradores con número PAUSA-xxxx: no se
              cobraron, y colarlas entre los resultados hace dudar de si algo
              se vendió o no. */
           AND s.status <> 'DRAFT'
           AND (s.sale_number ILIKE $3 OR s.customer_name ILIKE $3)
         ORDER BY rank DESC, s.id DESC`)}

      UNION ALL
      ${branch(`
        SELECT 'SALE_RETURN' AS kind, r.uuid::text AS uuid,
               r.return_number AS label,
               'Devolución · ' || to_char(r.created_at, 'DD/MM/YYYY') AS detail,
               NULL AS extra,
               '/devoluciones' AS href,
               ${rankOf('r.return_number')} AS rank
          FROM sale_returns r
         WHERE r.store_id = ANY($1) AND r.return_number ILIKE $3
         ORDER BY rank DESC, r.id DESC`)}

      UNION ALL
      ${branch(`
        SELECT 'PURCHASE' AS kind, pu.uuid::text AS uuid,
               pu.purchase_number AS label,
               'Compra · ' || to_char(pu.created_at, 'DD/MM/YYYY') AS detail,
               NULL AS extra,
               '/compras' AS href,
               ${rankOf('pu.purchase_number')} AS rank
          FROM purchases pu
         WHERE pu.store_id = ANY($1)
           AND (pu.purchase_number ILIKE $3
                OR pu.supplier_invoice_number ILIKE $3)
         ORDER BY rank DESC, pu.id DESC`)}

      UNION ALL
      ${branch(`
        SELECT 'EXPENSE' AS kind, e.uuid::text AS uuid,
               e.expense_number AS label,
               coalesce(left(e.description, 80), 'Gasto') AS detail,
               NULL AS extra,
               '/gastos' AS href,
               ${rankOf('e.expense_number')} AS rank
          FROM expenses e
         WHERE e.store_id = ANY($1) AND e.deleted_at IS NULL
           AND (e.expense_number ILIKE $3 OR e.description ILIKE $3)
         ORDER BY rank DESC, e.id DESC`)}

      UNION ALL
      ${branch(`
        SELECT 'DELIVERY' AS kind, d.uuid::text AS uuid,
               d.delivery_number AS label,
               coalesce(d.recipient_name, 'Entrega') AS detail,
               NULL AS extra,
               '/entregas' AS href,
               ${rankOf('d.delivery_number')} AS rank
          FROM deliveries d
         WHERE d.store_id = ANY($1)
           AND (d.delivery_number ILIKE $3 OR d.recipient_name ILIKE $3)
         ORDER BY rank DESC, d.id DESC`)}

      UNION ALL
      ${branch(`
        SELECT 'SUPPLIER' AS kind, sp.uuid::text AS uuid,
               btrim(coalesce(sp.business_name,
                              coalesce(sp.firstname, '') || ' ' ||
                              coalesce(sp.lastname, ''))) AS label,
               coalesce(sp.supplier_code, sp.phone, 'Proveedor') AS detail,
               NULL AS extra,
               '/proveedores' AS href,
               ${rankOf(`coalesce(sp.business_name, coalesce(sp.firstname, '') || ' ' || coalesce(sp.lastname, ''))`)} AS rank
          FROM suppliers sp
         WHERE sp.store_id = ANY($1) AND sp.deleted_at IS NULL
           AND ((coalesce(sp.business_name, '') || ' ' ||
                 coalesce(sp.firstname, '') || ' ' ||
                 coalesce(sp.lastname, '')) ILIKE $3
                OR sp.supplier_code ILIKE $3 OR sp.phone ILIKE $3)
         ORDER BY rank DESC`)}

      UNION ALL
      ${branch(`
        SELECT 'EMPLOYEE' AS kind, em.uuid::text AS uuid,
               btrim(coalesce(em.firstname, '') || ' ' ||
                     coalesce(em.lastname, '')) AS label,
               coalesce(em.employee_code, em.phone, 'Empleado') AS detail,
               NULL AS extra,
               '/empleados/' || em.uuid::text AS href,
               ${rankOf(`coalesce(em.firstname, '') || ' ' || coalesce(em.lastname, '')`)} AS rank
          FROM employees em
         WHERE em.store_id = ANY($1) AND em.deleted_at IS NULL
           AND ((coalesce(em.firstname, '') || ' ' ||
                 coalesce(em.lastname, '')) ILIKE $3
                OR em.employee_code ILIKE $3 OR em.identity_document ILIKE $3)
         ORDER BY rank DESC`)}

      UNION ALL
      ${branch(`
        SELECT 'JOURNAL_ENTRY' AS kind, je.uuid::text AS uuid,
               je.entry_number AS label,
               coalesce(left(je.description, 80), 'Asiento') AS detail,
               NULL AS extra,
               '/contabilidad' AS href,
               ${rankOf('je.entry_number')} AS rank
          FROM journal_entries je
         WHERE je.store_id = ANY($1)
           AND (je.entry_number ILIKE $3 OR je.description ILIKE $3)
         ORDER BY rank DESC, je.id DESC`)}

      UNION ALL
      ${branch(`
        SELECT 'ACCOUNT' AS kind, a.uuid::text AS uuid,
               a.code || ' · ' || a.name AS label,
               'Cuenta contable' AS detail,
               NULL AS extra,
               '/contabilidad' AS href,
               ${rankOf('a.name')} AS rank
          FROM accounts a
         WHERE a.store_id = ANY($1) AND a.is_active
           AND (a.name ILIKE $3 OR a.code ILIKE $3)
         ORDER BY rank DESC, a.code`)}

      ORDER BY rank DESC, label
    `;
  }
}
