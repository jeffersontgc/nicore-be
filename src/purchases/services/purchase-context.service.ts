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

/** Lo que hace falta de la tienda para escribir una compra. */
export interface PurchaseContext {
  storeId: number;
  branchId: number;
  currencyCode: string;
  taxEnabled: boolean;
}

/** Un proveedor ya resuelto. */
export interface ResolvedSupplier {
  id: number;
  uuid: string;
  name: string;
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
        branch_id: string | null;
      }>
    >(
      `
      SELECT s.currency_code,
             coalesce(st.tax_enabled, false) AS tax_enabled,
             b.id                            AS branch_id
        FROM stores s
        LEFT JOIN store_settings st ON st.store_id = s.id
        LEFT JOIN store_branches b  ON b.store_id = s.id
                                   AND b.uuid = $2
                                   AND b.deleted_at IS NULL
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

    return {
      id: supplier.id,
      uuid: supplier.uuid,
      name:
        supplier.businessName?.trim() ||
        [supplier.firstname, supplier.lastname]
          .filter(Boolean)
          .join(' ')
          .trim() ||
        'el proveedor',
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
          id: row.id,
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
