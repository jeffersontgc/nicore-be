import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  FetchRatesViewArgs,
  FetchRateSummaryArgs,
  RateOrder,
  RateScope,
} from '../dto/fetch-rate-views.args';
import {
  CurrencyRow,
  RatePairRow,
  RatePoint,
  RateRow,
  RatesView,
  RateSummary,
} from '../models/rate-views';

type Row = Record<string, string | null>;

const paginate = <T>(page: number, take: number, data: T[], total: number) => {
  const lastPage = Math.ceil(total / take) || 1;
  return {
    data,
    total,
    currentPage: page,
    prevPage: page - 1 < 1 ? null : page - 1,
    nextPage: page + 1 > lastPage ? null : page + 1,
    lastPage,
  };
};

const maybeNum = (value: string | null): number | null =>
  value === null ? null : Number(value);
const date = (value: string | null): Date | null =>
  value ? new Date(value) : null;

/**
 * Las pantallas de tipo de cambio.
 *
 * SQL plano, como en el resto de los módulos. Aquí hay una razón extra: la
 * variación de cada fila sale de comparar con la anterior del **mismo par y la
 * misma fuente**, y eso es una función de ventana. Calcularlo en el cliente
 * obligaría a traer la serie entera para pintar una página.
 *
 * **Las tasas globales conviven con las de la tienda.** La publicación del banco
 * central no es de nadie —vive sin store_id— y la tasa con la que el negocio
 * opera de cara al público sí es suya. Toda consulta trae las dos y marca cuál
 * es cuál: sin esa marca no se puede contestar "¿cuál estoy usando yo?".
 */
@Injectable()
export class RateViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── El histórico ─────────────────────────────────────────────────────────

  async findAll(
    scope: TenantScope,
    args: FetchRatesViewArgs,
  ): Promise<RatesView> {
    const { page, take } = args;
    const skip = (page - 1) * take;

    const params: unknown[] = [
      scope.effectiveStoreIds,
      args.from?.toUpperCase() || null,
      args.to?.toUpperCase() || null,
      args.sources && args.sources.length > 0
        ? args.sources.map((source) => source.toUpperCase())
        : null,
      args.scope ?? RateScope.ALL,
      args.fromDate ?? null,
      args.toDate ?? null,
      args.createdByUuid ?? null,
      args.search?.trim() || null,
    ];

    // El alcance no es negociable: una tasa con tienda solo se ve si esa tienda
    // está en el alcance; las globales las ve cualquiera, porque la publicación
    // oficial no es información de un negocio concreto.
    const where = `
        (r.store_id IS NULL OR r.store_id = ANY($1::bigint[]))
    AND ($2::text IS NULL OR r.from_currency_code = $2)
    AND ($3::text IS NULL OR r.to_currency_code = $3)
    AND ($4::text[] IS NULL OR r.source::text = ANY($4::text[]))
    AND ($5::text = 'ALL'
         OR ($5::text = 'GLOBAL' AND r.store_id IS NULL)
         OR ($5::text = 'STORE'  AND r.store_id IS NOT NULL))
    AND ($6::date IS NULL OR r.rate_date >= $6::date)
    AND ($7::date IS NULL OR r.rate_date <= $7::date)
    AND ($8::uuid IS NULL OR usr.uuid = $8::uuid)
    AND ($9::text IS NULL OR r.notes ILIKE '%' || $9 || '%')`;

    const fromClause = `
        FROM exchange_rates r
        LEFT JOIN currencies cf ON cf.code = r.from_currency_code
        LEFT JOIN currencies ct ON ct.code = r.to_currency_code
        LEFT JOIN stores st     ON st.id = r.store_id
        LEFT JOIN users usr     ON usr.id = r.created_by`;

    const rows: Row[] = await this.dataSource.query(
      `
      WITH filtradas AS (
        SELECT r.uuid, r.from_currency_code, r.to_currency_code, r.rate,
               r.rate_date, r.source::text AS source, r.notes,
               r.store_id, r.created_at, r.updated_at,
               cf.name AS from_name, ct.name AS to_name,
               st.name AS store_name,
               NULLIF(btrim(concat_ws(' ', usr.firstname, usr.lastname)), '')
                 AS user_name,
               usr.uuid::text AS user_uuid,
               -- La anterior del mismo par, la misma fuente y el mismo dueño.
               -- Partir por store_id importa: comparar la comercial de la
               -- tienda con la oficial global daría una variación inventada.
               lag(r.rate) OVER (
                 PARTITION BY r.from_currency_code, r.to_currency_code,
                              r.source, r.store_id
                 ORDER BY r.rate_date
               ) AS previous_rate,
               lag(r.rate_date) OVER (
                 PARTITION BY r.from_currency_code, r.to_currency_code,
                              r.source, r.store_id
                 ORDER BY r.rate_date
               ) AS previous_date
        ${fromClause}
         WHERE ${where}
      )
      SELECT uuid::text AS uuid, from_currency_code, to_currency_code,
             from_name, to_name, rate, rate_date, source, notes,
             (store_id IS NOT NULL) AS is_store_rate, store_name,
             user_name, user_uuid, created_at, updated_at,
             previous_rate,
             CASE WHEN previous_rate IS NOT NULL AND previous_rate <> 0
                  THEN ((rate - previous_rate) / previous_rate) * 100 END
               AS change,
             CASE WHEN previous_date IS NOT NULL
                  THEN (rate_date - previous_date) END AS days_since
        FROM filtradas
       ORDER BY ${this.orderBy(args.order)}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}
      `,
      [...params, take, skip],
    );

    const [totals]: Array<Record<string, string | null>> =
      await this.dataSource.query(
        `
      SELECT count(*) AS total, min(r.rate) AS minimum, max(r.rate) AS maximum,
             avg(r.rate) AS average
      ${fromClause}
       WHERE ${where}
      `,
        params,
      );

    return {
      ...paginate(
        page,
        take,
        rows.map((row): RateRow => ({
          uuid: row.uuid as string,
          fromCurrencyCode: row.from_currency_code as string,
          toCurrencyCode: row.to_currency_code as string,
          fromCurrencyName: row.from_name,
          toCurrencyName: row.to_name,
          rate: Number(row.rate),
          rateDate: new Date(row.rate_date as string),
          source: row.source as string,
          notes: row.notes,
          isStoreRate: Boolean(row.is_store_rate),
          storeName: row.store_name,
          createdByName: row.user_name,
          createdByUuid: row.user_uuid,
          createdAt: new Date(row.created_at as string),
          updatedAt: new Date(row.updated_at as string),
          previousRate: maybeNum(row.previous_rate),
          change:
            row.change === null ? null : Number(Number(row.change).toFixed(3)),
          daysSincePrevious: maybeNum(row.days_since),
        })),
        Number(totals.total ?? 0),
      ),
      minimumRate: maybeNum(totals.minimum),
      maximumRate: maybeNum(totals.maximum),
      averageRate:
        totals.average === null
          ? null
          : Number(Number(totals.average).toFixed(6)),
    };
  }

  // ─── El resumen de un par ─────────────────────────────────────────────────

  async findSummary(
    scope: TenantScope,
    args: FetchRateSummaryArgs,
  ): Promise<RateSummary> {
    const from = args.from.toUpperCase();
    const to = args.to.toUpperCase();
    const days = args.days ?? 30;

    if (from === to) {
      throw new BadRequestException(
        'Las monedas de origen y destino tienen que ser distintas.',
      );
    }

    const params = [scope.effectiveStoreIds, from, to, days];
    // La consulta de las vigentes no usa el rango de dias, y Postgres rechaza
    // un parametro que se enlaza pero no se referencia. Es el mismo detalle
    // que rompio la consulta del catalogo del punto de venta.
    const currentParams = [scope.effectiveStoreIds, from, to];

    // La vigente de cada fuente: la última cuya fecha no pase de hoy. Con
    // respaldo a la anterior a propósito — si nadie registró la de hoy, la de
    // ayer sigue siendo la que se está usando, y esconderla sería peor que
    // enseñarla con su fecha.
    const [current]: Array<Record<string, string | null>> =
      await this.dataSource.query(
        `
      SELECT
        (SELECT rate FROM exchange_rates r
          WHERE r.from_currency_code = $2 AND r.to_currency_code = $3
            AND r.source = 'OFFICIAL' AND r.store_id IS NULL
            AND r.rate_date <= CURRENT_DATE
          ORDER BY r.rate_date DESC LIMIT 1) AS official_rate,
        (SELECT rate_date FROM exchange_rates r
          WHERE r.from_currency_code = $2 AND r.to_currency_code = $3
            AND r.source = 'OFFICIAL' AND r.store_id IS NULL
            AND r.rate_date <= CURRENT_DATE
          ORDER BY r.rate_date DESC LIMIT 1) AS official_date,
        (SELECT rate FROM exchange_rates r
          WHERE r.from_currency_code = $2 AND r.to_currency_code = $3
            AND r.source = 'COMMERCIAL'
            AND r.store_id = ANY($1::bigint[])
            AND r.rate_date <= CURRENT_DATE
          ORDER BY r.rate_date DESC LIMIT 1) AS commercial_rate,
        (SELECT rate_date FROM exchange_rates r
          WHERE r.from_currency_code = $2 AND r.to_currency_code = $3
            AND r.source = 'COMMERCIAL'
            AND r.store_id = ANY($1::bigint[])
            AND r.rate_date <= CURRENT_DATE
          ORDER BY r.rate_date DESC LIMIT 1) AS commercial_date,
        (SELECT max(rate_date) FROM exchange_rates r
          WHERE r.from_currency_code = $2 AND r.to_currency_code = $3
            AND (r.store_id IS NULL OR r.store_id = ANY($1::bigint[]))) AS last_date,
        -- Los dias se restan en SQL a proposito: rate_date llega como Date a
        -- medianoche UTC, y restarla en JavaScript con la zona local de
        -- Nicaragua corre el resultado un dia entero.
        (SELECT CURRENT_DATE - max(rate_date) FROM exchange_rates r
          WHERE r.from_currency_code = $2 AND r.to_currency_code = $3
            AND (r.store_id IS NULL OR r.store_id = ANY($1::bigint[]))
            AND r.rate_date <= CURRENT_DATE) AS days_since
      `,
        currentParams,
      );

    const series: Row[] = await this.dataSource.query(
      `
      SELECT r.rate_date, r.rate, r.source::text AS source
        FROM exchange_rates r
       WHERE r.from_currency_code = $2 AND r.to_currency_code = $3
         AND (r.store_id IS NULL OR r.store_id = ANY($1::bigint[]))
         AND r.rate_date >= CURRENT_DATE - ($4::int - 1)
         AND r.rate_date <= CURRENT_DATE
       ORDER BY r.rate_date, r.source
      `,
      params,
    );

    // Las cifras del rango salen solo de la oficial: mezclarla con la comercial
    // en el mismo minimo y maximo daria un rango que no es de ninguna de las
    // dos. Y por eso esta consulta no necesita las tiendas: sus parametros son
    // solo el par y los dias, y enlazar uno de mas hace que Postgres no pueda
    // deducir su tipo.
    const [range]: Array<Record<string, string | null>> =
      await this.dataSource.query(
        `
      SELECT min(rate) AS minimum, max(rate) AS maximum, avg(rate) AS average,
             (SELECT rate FROM exchange_rates r2
               WHERE r2.from_currency_code = $1 AND r2.to_currency_code = $2
                 AND r2.source = 'OFFICIAL' AND r2.store_id IS NULL
                 AND r2.rate_date >= CURRENT_DATE - ($3::int - 1)
               ORDER BY r2.rate_date LIMIT 1) AS first_rate,
             (SELECT rate FROM exchange_rates r2
               WHERE r2.from_currency_code = $1 AND r2.to_currency_code = $2
                 AND r2.source = 'OFFICIAL' AND r2.store_id IS NULL
                 AND r2.rate_date <= CURRENT_DATE
               ORDER BY r2.rate_date DESC LIMIT 1) AS last_rate
        FROM exchange_rates r
       WHERE r.from_currency_code = $1 AND r.to_currency_code = $2
         AND r.source = 'OFFICIAL' AND r.store_id IS NULL
         AND r.rate_date >= CURRENT_DATE - ($3::int - 1)
         AND r.rate_date <= CURRENT_DATE
      `,
        [from, to, days],
      );

    const official = maybeNum(current.official_rate);
    const commercial = maybeNum(current.commercial_rate);
    const first = maybeNum(range.first_rate);
    const last = maybeNum(range.last_rate);

    const daysSinceLast = maybeNum(current.days_since);

    return {
      from,
      to,
      officialRate: official,
      officialDate: date(current.official_date),
      commercialRate: commercial,
      commercialDate: date(current.commercial_date),
      spread:
        official !== null && commercial !== null && official !== 0
          ? Number((((commercial - official) / official) * 100).toFixed(3))
          : null,
      // Falta la de hoy cuando la última registrada no es de hoy. Es el aviso
      // que hace útil la pantalla: con el córdoba deslizándose todos los días,
      // operar con la tasa de la semana pasada cuesta plata en cada cambio.
      missingToday: daysSinceLast === null || daysSinceLast > 0,
      daysSinceLast,
      changeInRange:
        first !== null && last !== null && first !== 0
          ? Number((((last - first) / first) * 100).toFixed(3))
          : null,
      minimumRate: maybeNum(range.minimum),
      maximumRate: maybeNum(range.maximum),
      averageRate:
        range.average === null
          ? null
          : Number(Number(range.average).toFixed(6)),
      series: series.map((row): RatePoint => ({
        date: new Date(row.rate_date as string),
        rate: Number(row.rate),
        source: row.source as string,
      })),
    };
  }

  // ─── Catálogos ────────────────────────────────────────────────────────────

  /** Los pares que ya tienen tasa. Es lo que se ofrece en el selector. */
  async findPairs(scope: TenantScope): Promise<RatePairRow[]> {
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT r.from_currency_code AS "from", r.to_currency_code AS "to",
             cf.name AS from_name, ct.name AS to_name,
             count(*) AS rate_count,
             max(r.rate_date) AS latest_date,
             (SELECT r2.rate FROM exchange_rates r2
               WHERE r2.from_currency_code = r.from_currency_code
                 AND r2.to_currency_code = r.to_currency_code
                 AND (r2.store_id IS NULL OR r2.store_id = ANY($1::bigint[]))
               ORDER BY r2.rate_date DESC, r2.id DESC LIMIT 1) AS latest_rate
        FROM exchange_rates r
        LEFT JOIN currencies cf ON cf.code = r.from_currency_code
        LEFT JOIN currencies ct ON ct.code = r.to_currency_code
       WHERE r.store_id IS NULL OR r.store_id = ANY($1::bigint[])
       GROUP BY r.from_currency_code, r.to_currency_code, cf.name, ct.name
       ORDER BY rate_count DESC
      `,
      [scope.effectiveStoreIds],
    );

    return rows.map((row) => ({
      from: row.from as string,
      to: row.to as string,
      fromName: row.from_name,
      toName: row.to_name,
      latestRate: maybeNum(row.latest_rate),
      latestDate: date(row.latest_date),
      rateCount: Number(row.rate_count ?? 0),
    }));
  }

  /**
   * Las monedas del catálogo, marcando la de la tienda.
   *
   * La marca importa: la moneda en la que la tienda lleva sus cuentas es el
   * destino natural de toda conversión, y sin señalarla el selector obliga a
   * recordar cuál era.
   */
  async findCurrencies(scope: TenantScope): Promise<CurrencyRow[]> {
    const rows: Row[] = await this.dataSource.query(
      `
      SELECT c.code, c.name, c.symbol, c.decimal_digits, c.is_active,
             EXISTS (SELECT 1 FROM stores s
                      WHERE s.id = ANY($1::bigint[])
                        AND s.currency_code = c.code) AS is_store_currency
        FROM currencies c
       ORDER BY is_store_currency DESC, c.is_active DESC, c.code
      `,
      [scope.effectiveStoreIds],
    );

    return rows.map((row) => ({
      code: row.code as string,
      name: row.name as string,
      symbol: row.symbol,
      decimalDigits: Number(row.decimal_digits ?? 2),
      isActive: Boolean(row.is_active),
      isStoreCurrency: Boolean(row.is_store_currency),
    }));
  }

  private orderBy(order: RateOrder | undefined): string {
    switch (order) {
      case RateOrder.OLDEST:
        return 'rate_date ASC, source';
      case RateOrder.RATE:
        return 'rate DESC, rate_date DESC';
      default:
        return 'rate_date DESC, source';
    }
  }
}
