import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { FiscalRegime } from '../../utils/enums';

/** Lo que hace falta de la tienda para escribir una compra. */
export interface PurchaseContext {
  storeId: number;
  branchId: number;
  currencyCode: string;
  taxEnabled: boolean;
  /** Régimen de la tienda. Nulo = sin declarar. */
  storeRegime: FiscalRegime | null;
  /**
   * Hoy (`YYYY-MM-DD`) en la zona de la sucursal, o de la tienda si la
   * sucursal no tiene. No sale de `new Date()`: eso es UTC, y en Managua
   * (UTC-6) una compra registrada después de las 6 de la tarde quedaría con
   * fecha de mañana — y la del 31 a la noche, en el mes siguiente.
   */
  today: string;
}

/** Un proveedor ya resuelto. */
export interface ResolvedSupplier {
  id: number;
  uuid: string;
  name: string;
  /** Nombre o razón social para el snapshot, sin el texto de relleno. */
  legalName: string | null;
  taxId: string | null;
  fiscalRegime: FiscalRegime | null;
  paymentTermsDays: number;
  creditLimit: number;
}

/** Una variante ya resuelta, con lo que hace falta para comprarla. */
export interface ResolvedVariant {
  id: number;
  uuid: string;
  sku: string;
  name: string;
  costPrice: number;
}

/**
 * Lo que las tres patas de la compra necesitan resolver igual.
 *
 * Existe para que el pedido, la factura y la devolución no tengan cada uno su
 * propia copia de "buscá el proveedor", "buscá las variantes" y "redondeá el
 * dinero". Tres copias de eso divergen a la primera, y la que divergiría antes
 * es el redondeo, que es la que se nota en el total.
 */
@Injectable()
export class PurchaseContextService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async load(scope: TenantScope, branchUuid: string): Promise<PurchaseContext> {
    const storeId = this.singleStoreId(scope);

    const [row] = await this.dataSource.query<
      Array<{
        currency_code: string;
        tax_enabled: boolean;
        fiscal_regime: FiscalRegime | null;
        branch_id: string | null;
        today: string;
      }>
    >(
      `
      SELECT s.currency_code,
             coalesce(st.tax_enabled, false) AS tax_enabled,
             s.fiscal_regime,
             b.id                            AS branch_id,
             (now() AT TIME ZONE coalesce(NULLIF(bs.timezone, ''), s.timezone))
               ::date::text                  AS today
        FROM stores s
        LEFT JOIN store_settings st ON st.store_id = s.id
        LEFT JOIN store_branches b  ON b.store_id = s.id
                                   AND b.uuid = $2
                                   AND b.deleted_at IS NULL
        LEFT JOIN branch_settings bs ON bs.store_branch_id = b.id
       WHERE s.id = $1
      `,
      [storeId, branchUuid],
    );

    if (!row) throw new NotFoundException('Tienda no encontrada');
    if (!row.branch_id) {
      throw new NotFoundException(`Sucursal ${branchUuid} no encontrada`);
    }

    return {
      storeId,
      branchId: Number(row.branch_id),
      currencyCode: row.currency_code,
      taxEnabled: row.tax_enabled,
      storeRegime: row.fiscal_regime,
      today: row.today,
    };
  }

  async supplier(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<ResolvedSupplier> {
    const supplier = await manager.findOne(Supplier, {
      where: { uuid, storeId },
    });
    if (!supplier)
      throw new NotFoundException(`Proveedor ${uuid} no encontrado`);

    const legalName =
      supplier.businessName?.trim() ||
      [supplier.firstname, supplier.lastname]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      null;

    return {
      id: supplier.id,
      uuid: supplier.uuid,
      name: legalName ?? 'el proveedor',
      legalName,
      taxId: supplier.taxId ?? null,
      fiscalRegime: supplier.fiscalRegime ?? null,
      paymentTermsDays: Number(supplier.paymentTermsDays ?? 0),
      creditLimit: Number(supplier.creditLimit ?? 0),
    };
  }

  /**
   * Resuelve las variantes en **una consulta**, no una por línea.
   *
   * Una factura de doscientos renglones no puede costar doscientos viajes.
   */
  async variants(
    manager: EntityManager,
    storeId: number,
    uuids: string[],
  ): Promise<Map<string, ResolvedVariant>> {
    const unique = [...new Set(uuids)];
    const rows = await manager.find(ProductVariant, {
      where: { uuid: In(unique), storeId },
      relations: { product: true },
    });

    if (rows.length !== unique.length) {
      const found = new Set(rows.map((row) => row.uuid));
      const missing = unique.find((uuid) => !found.has(uuid));
      throw new NotFoundException(
        `El producto ${missing} no está en el catálogo de esta tienda.`,
      );
    }

    return new Map(
      rows.map((row) => [
        row.uuid,
        {
          // `bigint` llega como string desde pg aunque la entidad diga
          // number; sin esto, los mapas por id (impuestos de la variante)
          // no encuentran nada y la línea queda sin IVA.
          id: Number(row.id),
          uuid: row.uuid,
          sku: row.sku,
          name: row.name
            ? `${row.product?.name ?? ''} · ${row.name}`.trim()
            : (row.product?.name ?? row.sku),
          costPrice: Number(row.costPrice),
        },
      ]),
    );
  }

  /** Redondeo a dos decimales, que es como se guarda el dinero. */
  round(value: number): number {
    return Math.round(value * 100) / 100;
  }

  assertNoRepeats(uuids: string[], message: string): void {
    if (new Set(uuids).size !== uuids.length) {
      throw new BadRequestException(message);
    }
  }

  /**
   * La compra se escribe siempre sobre una tienda concreta.
   *
   * `storeUuid` es obligatorio en la entrada y TenantGuard ya lo verificó; si
   * faltara, es que el resolver olvidó el guard.
   */
  singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar en qué tienda se registra la compra.',
      );
    }
    return scope.requestedStoreId;
  }

  formatCordobas(value: number): string {
    return `C$ ${value.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
