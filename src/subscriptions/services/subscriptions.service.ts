import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { Store } from '../../stores/entities/store.entity';
import { Module } from '../entities/module.entity';
import { Plan } from '../entities/plan.entity';
import { StoreSubscription } from '../entities/store-subscription.entity';
import { EffectiveLimit } from '../models/subscriptions';

/** Fila de código de módulo devuelta por la consulta de cascada. */
interface ModuleCodeRow {
  code: string;
}

/** Fila de límite resuelto. `limit_value` nulo significa sin tope. */
interface LimitRow {
  limit_key: string;
  limit_value: number | null;
}

/**
 * Resuelve qué puede hacer hoy una tienda: qué módulos ve y hasta dónde puede
 * crecer. Son las dos primeras capas del modelo comercial (ver
 * docs/plans-and-billing.md); la tercera —si puede operar hoy— la decide el
 * estado de la suscripción en el login, no aquí.
 *
 * A propósito no se cruzan: un módulo habilitado lo sigue estando aunque la
 * suscripción esté en mora. Mezclarlas obligaría a que cada consulta de
 * visibilidad conociera las reglas de cobranza.
 */
@Injectable()
export class SubscriptionsService {
  constructor(
    @InjectRepository(StoreSubscription)
    private readonly subscriptionRepo: Repository<StoreSubscription>,
    @InjectRepository(Plan) private readonly planRepo: Repository<Plan>,
    @InjectRepository(Module) private readonly moduleRepo: Repository<Module>,
    @InjectRepository(Store) private readonly storeRepo: Repository<Store>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  // ─── Resolución en cascada de módulos ───────────────────────────────────────

  /**
   * Códigos de los módulos realmente habilitados para una tienda.
   *
   * La cascada, en orden de autoridad:
   *
   *   1. **Núcleo** — `modules.is_core` está siempre encendido. Sin usuarios,
   *      tiendas, configuración y auditoría la tienda no puede ni administrarse.
   *   2. **Techo del plan** — `plan_modules` es el máximo absoluto. Un módulo
   *      fuera del techo no se enciende nunca, aunque `store_modules` diga que
   *      sí: si no, un ajuste mal hecho regala módulos que nadie pagó.
   *   3. **Ajuste de la tienda** — dentro de ese techo, una fila en
   *      `store_modules` manda: `true` enciende, `false` apaga. Es una decisión
   *      explícita del superadministrador y por eso pesa más que la plantilla.
   *   4. **Plantilla del tipo de negocio** — solo si no hay fila en
   *      `store_modules`, decide `business_type_modules`. Es la sugerencia con
   *      la que nace la tienda, no una restricción.
   *
   * Se escribe en SQL crudo en vez de con el query builder porque la cascada
   * es precisamente lo que expresan bien el `COALESCE` y los `EXISTS`: la
   * diferencia entre "no hay fila" y "hay fila con `false`" es el corazón de la
   * regla, y en TypeScript saldría un puñado de consultas sueltas y varios
   * `Map` para volver a juntar lo que la base ya sabe combinar en un paso.
   *
   * Nota: `storeId` es el id **interno** de la tienda, no su uuid. Este método
   * lo consumen guards y otros servicios que ya trabajan con el alcance
   * verificado (`TenantScope.effectiveStoreIds`).
   */
  async findEffectiveModules(storeId: number): Promise<string[]> {
    const rows: ModuleCodeRow[] = await this.dataSource.query(
      `
      WITH tienda AS (
        SELECT s.id,
               s.business_type_id,
               sub.plan_id
          FROM stores s
          LEFT JOIN store_subscriptions sub ON sub.store_id = s.id
         WHERE s.id = $1
           AND s.deleted_at IS NULL
      )
      SELECT m.code
        FROM modules m
        CROSS JOIN tienda t
       WHERE m.is_active
         AND (
           -- 1. El núcleo no se discute.
           m.is_core
           OR (
             -- 2. Techo del plan: sin esto, nada de lo de abajo cuenta.
             EXISTS (
               SELECT 1 FROM plan_modules pm
                WHERE pm.plan_id = t.plan_id
                  AND pm.module_id = m.id
             )
             AND COALESCE(
               -- 3. Ajuste explícito de la tienda, si existe.
               (SELECT sm.is_enabled FROM store_modules sm
                 WHERE sm.store_id = t.id
                   AND sm.module_id = m.id),
               -- 4. Si no hay ajuste, la plantilla del tipo de negocio.
               EXISTS (
                 SELECT 1 FROM business_type_modules btm
                  WHERE btm.business_type_id = t.business_type_id
                    AND btm.module_id = m.id
               )
             )
           )
         )
       ORDER BY m.sort_order, m.code
      `,
      [storeId],
    );

    // Una tienda sin suscripción deja `plan_id` nulo, el techo queda vacío y
    // solo sobreviven los módulos de núcleo. Es deliberado: ante una
    // configuración incompleta se cierra, no se abre.
    if (rows.length === 0) await this.assertStoreExists(storeId);

    return rows.map((row) => row.code);
  }

  /**
   * Indica si un módulo concreto está habilitado para la tienda.
   *
   * Reutiliza la consulta de cascada en vez de repetirla filtrada por código:
   * dos versiones de la misma regla terminan divergiendo, y aquí divergir
   * significa dar acceso a lo que no se vendió.
   */
  async isModuleEnabled(storeId: number, moduleCode: string): Promise<boolean> {
    const codes = await this.findEffectiveModules(storeId);
    return codes.includes(moduleCode);
  }

  // ─── Resolución en cascada de límites ───────────────────────────────────────

  /**
   * Límites aplicables a la tienda, indexados por clave.
   *
   * Manda `store_limits` si hay fila para esa clave; si no, `plan_limits`. El
   * valor `null` significa **sin tope**, no cero.
   *
   * El `FULL OUTER JOIN` en SQL crudo no es adorno: hace falta distinguir
   * "la tienda no tiene ajuste" de "la tienda tiene un ajuste sin tope". Un
   * `COALESCE(sl.limit_value, pl.limit_value)` sería más corto y estaría mal,
   * porque un `null` guardado a propósito para quitar el tope caería otra vez
   * en el valor del plan. Y es `FULL` para no perder las claves que existen a
   * un solo lado: un límite concedido a la tienda que su plan ni contempla.
   */
  async findEffectiveLimits(
    storeId: number,
  ): Promise<Record<string, number | null>> {
    const rows: LimitRow[] = await this.dataSource.query(
      `
      SELECT COALESCE(sl.limit_key, pl.limit_key) AS limit_key,
             CASE
               WHEN sl.limit_key IS NOT NULL THEN sl.limit_value
               ELSE pl.limit_value
             END AS limit_value
        FROM (
          SELECT pl.limit_key, pl.limit_value
            FROM plan_limits pl
            JOIN store_subscriptions sub ON sub.plan_id = pl.plan_id
           WHERE sub.store_id = $1
        ) pl
        FULL OUTER JOIN (
          SELECT limit_key, limit_value
            FROM store_limits
           WHERE store_id = $1
        ) sl ON sl.limit_key = pl.limit_key
       ORDER BY 1
      `,
      [storeId],
    );

    const limits: Record<string, number | null> = {};
    for (const row of rows) {
      limits[row.limit_key] =
        row.limit_value === null ? null : Number(row.limit_value);
    }
    return limits;
  }

  /**
   * Valor de un límite concreto. Devuelve `null` cuando no hay tope, y también
   * cuando la clave no está configurada en ningún lado: un límite que nadie
   * definió no puede bloquear una operación.
   */
  async getLimit(storeId: number, limitKey: string): Promise<number | null> {
    const limits = await this.findEffectiveLimits(storeId);
    return limits[limitKey] ?? null;
  }

  // ─── Consultas del alcance de la petición ───────────────────────────────────

  /** Suscripción de la tienda del alcance, con su plan. */
  async findSubscription(scope: TenantScope): Promise<StoreSubscription> {
    const subscription = await this.subscriptionRepo.findOne({
      where: { storeId: In(scope.effectiveStoreIds) },
      relations: { plan: true, store: true },
    });

    if (!subscription) {
      throw new NotFoundException('La tienda no tiene suscripción registrada');
    }

    // Postgres devuelve numeric como texto: sin convertir, los importes
    // saldrían como string por la API y cualquier suma los concatenaría.
    if (subscription.agreedPrice != null) {
      subscription.agreedPrice = Number(subscription.agreedPrice);
    }
    if (subscription.plan) {
      subscription.plan.referencePrice = Number(
        subscription.plan.referencePrice,
      );
    }

    return subscription;
  }

  /** Códigos de módulo habilitados para la tienda del alcance. */
  findEnabledModules(scope: TenantScope): Promise<string[]> {
    return this.findEffectiveModules(this.resolveScopedStoreId(scope));
  }

  /** Límites aplicables a la tienda del alcance, listos para GraphQL. */
  async findEnabledLimits(scope: TenantScope): Promise<EffectiveLimit[]> {
    const limits = await this.findEffectiveLimits(
      this.resolveScopedStoreId(scope),
    );
    return Object.entries(limits).map(([key, value]) => ({ key, value }));
  }

  // ─── Catálogos de plataforma ────────────────────────────────────────────────

  /** Planes vigentes, en orden de presentación. */
  async findAllPlans(): Promise<Plan[]> {
    const plans = await this.planRepo.find({
      where: { isActive: true },
      order: { sortOrder: 'ASC', code: 'ASC' },
    });
    // `numeric` llega como texto desde Postgres; el campo se expone como Float.
    for (const plan of plans) plan.referencePrice = Number(plan.referencePrice);
    return plans;
  }

  /** Catálogo de módulos vigentes, en orden de menú. */
  findAllModules(): Promise<Module[]> {
    return this.moduleRepo.find({
      where: { isActive: true },
      order: { sortOrder: 'ASC', code: 'ASC' },
    });
  }

  // ─── Helpers internos ───────────────────────────────────────────────────────

  /**
   * Tienda sobre la que resolver módulos y límites.
   *
   * Se exige una sola: la respuesta describe a una tienda concreta y devolver
   * la de cualquiera de las accesibles, en una membresía con varias, sería
   * arbitrario. Quien tenga más de una debe elegirla con `storeUuid`, que es
   * justo lo que TenantGuard ya verificó.
   */
  private resolveScopedStoreId(scope: TenantScope): number {
    const storeIds = scope.effectiveStoreIds;

    if (storeIds.length === 0) {
      throw new BadRequestException('La sesión no tiene ninguna tienda');
    }
    if (storeIds.length > 1) {
      throw new BadRequestException(
        'Indica la tienda con storeUuid: la sesión abre varias',
      );
    }

    return storeIds[0];
  }

  /**
   * La consulta de cascada devuelve cero filas tanto para una tienda que no
   * existe como para una sin módulos, así que solo se comprueba cuando ya no
   * hay nada que devolver: no vale la pena una consulta extra en el camino
   * bueno, que es el que recorren los guards en cada petición.
   */
  private async assertStoreExists(storeId: number): Promise<void> {
    const exists = await this.storeRepo.exists({ where: { id: storeId } });
    if (!exists) throw new NotFoundException(`Tienda ${storeId} no encontrada`);
  }
}
