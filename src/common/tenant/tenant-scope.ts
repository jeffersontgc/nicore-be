import { ForbiddenException } from '@nestjs/common';
import { In, FindOptionsWhere } from 'typeorm';

/**
 * Alcance de la petición: sobre qué tiendas puede operar la sesión.
 *
 * La membresía (`users_tenants`) ya viene resuelta y verificada del token —
 * JwtStrategy la carga en cada petición— así que aquí solo quedan las tiendas
 * que esa membresía abre.
 *
 * El `storeUuid` que envía el cliente sirve para elegir una de ellas, nunca
 * para ampliar el conjunto: quien manda el parámetro elige su valor, y los
 * uuid aparecen en cualquier respuesta de la API.
 */
export class TenantScope {
  constructor(
    /** id interno del usuario autenticado. */
    readonly userId: number,
    /** Membresía activa de la sesión (`users_tenants.id`). */
    readonly tenantId: number,
    /** Tiendas que abre esa membresía. */
    readonly storeIds: number[],
    /** Tienda concreta pedida por el cliente, ya verificada. */
    readonly requestedStoreId?: number,
  ) {}

  /** true si la membresía todavía no tiene ninguna tienda. */
  get isEmpty(): boolean {
    return this.storeIds.length === 0;
  }

  /**
   * Tiendas sobre las que debe operar la consulta: la pedida si el cliente
   * indicó una, y si no, todas las de la membresía.
   */
  get effectiveStoreIds(): number[] {
    return this.requestedStoreId ? [this.requestedStoreId] : this.storeIds;
  }

  /**
   * Condición lista para el `where` de entidades con columna `storeId`:
   *
   *   where: { ...scope.whereStore(), status: ProductStatus.ACTIVE }
   */
  whereStore<T extends { storeId?: number }>(): FindOptionsWhere<T> {
    return { storeId: In(this.effectiveStoreIds) } as FindOptionsWhere<T>;
  }

  /** Igual, para entidades que llegan a la tienda por una relación anidada. */
  whereStoreVia(relation: string): Record<string, unknown> {
    return { [relation]: { id: In(this.effectiveStoreIds) } };
  }

  /**
   * Comprueba que una tienda esté dentro del alcance. Se usa cuando la tienda
   * no llega como argumento sino desde un registro ya cargado.
   */
  assertOwnsStore(storeId: number): void {
    if (!this.storeIds.includes(storeId)) {
      throw new ForbiddenException('No tienes acceso a esta tienda');
    }
  }
}
