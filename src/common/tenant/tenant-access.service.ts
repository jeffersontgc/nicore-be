import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from './tenant-scope';

interface IdRow {
  id: string;
}

/**
 * Las tiendas de una membresía cambian poco y una sola pantalla puede lanzar
 * varias consultas seguidas, así que se memorizan brevemente.
 *
 * El TTL es corto a propósito: quitarle una tienda a alguien no debería tardar
 * en surtir efecto. Un minuto amortiza la ráfaga de una pantalla sin dejar
 * permisos obsoletos circulando.
 */
const SCOPE_CACHE_TTL_MS = 60_000;

@Injectable()
export class TenantAccessService {
  private readonly cache = new Map<
    number,
    { expiresAt: number; storeIds: number[] }
  >();

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Tiendas que abre una membresía, por dos vías:
   *
   *   1. La membresía es dueña de la tienda (`stores.user_tenant_id`).
   *   2. La tienda le fue asignada (`users_tenants_stores`), que es el caso
   *      del empleado que trabaja en una tienda concreta sin ser dueño.
   */
  async findAccessibleStoreIds(tenantId: number): Promise<number[]> {
    const rows: IdRow[] = await this.dataSource.query(
      `
      SELECT s.id
        FROM stores s
       WHERE s.user_tenant_id = $1
         AND s.deleted_at IS NULL
      UNION
      SELECT uts.store_id AS id
        FROM users_tenants_stores uts
        JOIN stores s ON s.id = uts.store_id
       WHERE uts.user_tenant_id = $1
         AND s.deleted_at IS NULL
      `,
      [tenantId],
    );
    return rows.map((r) => Number(r.id));
  }

  /**
   * Construye el alcance verificado de la petición.
   *
   * El `storeUuid` que manda el cliente elige dentro de lo suyo; comprobarlo
   * contra las tiendas de la membresía es lo que impide que sirva para
   * salirse. Se rechaza con 403 y no con 404 porque el usuario está
   * autenticado y la tienda existe: simplemente no es suya, y fingir que no
   * existe complicaría diagnosticar problemas reales de permisos.
   */
  async buildScope(
    userId: number,
    tenantId: number,
    requestedStoreUuid?: string,
  ): Promise<TenantScope> {
    const storeIds = await this.loadStoreIds(tenantId);

    if (!requestedStoreUuid) {
      return new TenantScope(userId, tenantId, storeIds);
    }

    const rows: IdRow[] = await this.dataSource.query(
      `SELECT id FROM stores WHERE uuid = $1 AND deleted_at IS NULL LIMIT 1`,
      [requestedStoreUuid],
    );
    if (rows.length === 0) {
      throw new NotFoundException(`Tienda ${requestedStoreUuid} no encontrada`);
    }

    const requestedStoreId = Number(rows[0].id);
    if (!storeIds.includes(requestedStoreId)) {
      throw new ForbiddenException('No tienes acceso a esta tienda');
    }

    return new TenantScope(userId, tenantId, storeIds, requestedStoreId);
  }

  /** Tiendas de la membresía, memorizadas brevemente. */
  private async loadStoreIds(tenantId: number): Promise<number[]> {
    const cached = this.cache.get(tenantId);
    if (cached && cached.expiresAt > Date.now()) return cached.storeIds;

    const storeIds = await this.findAccessibleStoreIds(tenantId);
    this.cache.set(tenantId, {
      storeIds,
      expiresAt: Date.now() + SCOPE_CACHE_TTL_MS,
    });
    return storeIds;
  }

  /**
   * Descarta lo memorizado de una membresía. Debe llamarse al cambiar su
   * acceso a tiendas, para que la revocación surta efecto sin esperar al TTL.
   */
  invalidate(tenantId: number): void {
    this.cache.delete(tenantId);
  }
}
