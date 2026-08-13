import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { SubscriptionStatus } from '../utils/enums';

/** Resultado de comprobar si una membresía puede iniciar sesión. */
export interface SuspensionCheck {
  /** true si alguna de las tiendas de la membresía está suspendida. */
  isSuspended: boolean;
  /**
   * true si el usuario entra en modo restringido: solo alcanza la pantalla de
   * cuenta suspendida y la exportación de su histórico.
   */
  isRestricted: boolean;
  reason?: string;
}

interface SuspendedRow {
  store_name: string;
  suspension_reason: string | null;
}

@Injectable()
export class SuspensionService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Decide si una membresía puede iniciar sesión y en qué modo.
   *
   * Reglas acordadas (docs/plans-and-billing.md):
   *   - Empleado en tienda suspendida: se rechaza, no se emite token.
   *   - Dueño en tienda suspendida: se emite token restringido, que solo
   *     alcanza la pantalla de suspensión y la descarga de su histórico.
   *
   * La excepción del dueño existe porque parte de esos datos el negocio está
   * obligado a conservar; bloquearlos del todo convierte una gestión de cobro
   * en una discusión sobre secuestro de datos.
   */
  async check(
    userTenantId: number,
    isOwner: boolean,
  ): Promise<SuspensionCheck> {
    const rows: SuspendedRow[] = await this.dataSource.query(
      `
      SELECT s.name AS store_name, sub.suspension_reason
        FROM store_subscriptions sub
        JOIN stores s ON s.id = sub.store_id
       WHERE sub.status = $2
         AND s.deleted_at IS NULL
         AND (
           s.user_tenant_id = $1
           OR EXISTS (
             SELECT 1 FROM users_tenants_stores uts
              WHERE uts.user_tenant_id = $1 AND uts.store_id = s.id
           )
         )
       LIMIT 1
      `,
      [userTenantId, SubscriptionStatus.SUSPENDED],
    );

    if (rows.length === 0) {
      return { isSuspended: false, isRestricted: false };
    }

    const reason =
      rows[0].suspension_reason ??
      'Tu cuenta ha sido suspendida por falta de pago. Contacta a tu asesor para regularizarla.';

    if (!isOwner) {
      throw new ForbiddenException(reason);
    }

    return { isSuspended: true, isRestricted: true, reason };
  }

  /** Datos de la suspensión que ve el dueño en su pantalla restringida. */
  async findSuspensionDetail(
    userTenantId: number,
  ): Promise<SuspensionDetail | null> {
    const rows: SuspensionDetailRow[] = await this.dataSource.query(
      `
      SELECT s.uuid          AS store_uuid,
             s.name          AS store_name,
             sub.suspension_reason,
             sub.suspended_at,
             p.name          AS plan_name,
             COALESCE(SUM(c.amount - c.paid_amount) FILTER (
               WHERE c.status IN ('PENDING', 'PARTIAL', 'OVERDUE')
             ), 0)           AS total_due,
             MIN(c.due_date) FILTER (
               WHERE c.status IN ('PENDING', 'PARTIAL', 'OVERDUE')
             )               AS oldest_due_date,
             col.firstname   AS collector_firstname,
             col.lastname    AS collector_lastname,
             col.phone       AS collector_phone
        FROM store_subscriptions sub
        JOIN stores s ON s.id = sub.store_id
        JOIN plans p ON p.id = sub.plan_id
        LEFT JOIN platform_charges c ON c.subscription_id = sub.id
        LEFT JOIN users col ON col.id = sub.collector_id
       WHERE sub.status = $2
         AND s.deleted_at IS NULL
         AND (
           s.user_tenant_id = $1
           OR EXISTS (
             SELECT 1 FROM users_tenants_stores uts
              WHERE uts.user_tenant_id = $1 AND uts.store_id = s.id
           )
         )
       GROUP BY s.uuid, s.name, sub.suspension_reason, sub.suspended_at,
                p.name, col.firstname, col.lastname, col.phone
       LIMIT 1
      `,
      [userTenantId, SubscriptionStatus.SUSPENDED],
    );

    if (rows.length === 0) return null;
    const r = rows[0];

    return {
      storeUuid: r.store_uuid,
      storeName: r.store_name,
      planName: r.plan_name,
      reason: r.suspension_reason ?? 'Cuenta suspendida por falta de pago',
      suspendedAt: r.suspended_at,
      totalDue: Number(r.total_due),
      oldestDueDate: r.oldest_due_date,
      collectorName: r.collector_firstname
        ? `${r.collector_firstname} ${r.collector_lastname ?? ''}`.trim()
        : null,
      collectorPhone: r.collector_phone,
    };
  }
}

interface SuspensionDetailRow {
  store_uuid: string;
  store_name: string;
  plan_name: string;
  suspension_reason: string | null;
  suspended_at: Date | null;
  total_due: string;
  oldest_due_date: string | null;
  collector_firstname: string | null;
  collector_lastname: string | null;
  collector_phone: string | null;
}

/** Lo que ve el dueño de una tienda suspendida. */
export interface SuspensionDetail {
  storeUuid: string;
  storeName: string;
  planName: string;
  reason: string;
  suspendedAt: Date | null;
  totalDue: number;
  oldestDueDate: string | null;
  collectorName: string | null;
  collectorPhone: string | null;
}
