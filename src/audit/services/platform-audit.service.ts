import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { AuditAction, AuditActorType } from '../../utils/enums';
import { FetchPlatformAuditArgs } from '../dto/fetch-platform-audit.args';
import {
  AuditChangeRow,
  PlatformAuditDetail,
  PlatformAuditPaginated,
  PlatformAuditRow,
} from '../models/platform-audit';

/** Fila cruda del registro. */
interface AuditRow {
  uuid: string;
  action: AuditAction;
  actor_type: AuditActorType;
  entity_type: string;
  entity_id: string | null;
  description: string | null;
  user_uuid: string | null;
  user_name: string | null;
  user_email: string | null;
  store_uuid: string | null;
  store_name: string | null;
  branch_name: string | null;
  ip_address: string | null;
  created_at: Date | string;
  change_count: string;
  user_agent?: string | null;
  request_id?: string | null;
  metadata?: Record<string, unknown> | null;
}

/**
 * El registro de auditoría visto desde la plataforma.
 *
 * `AuditService` acota por `TenantScope` y responde "qué pasó en mi tienda".
 * Este mira todo, que es lo que hace falta cuando la pregunta es *"¿quién
 * suspendió a este cliente y cuándo?"* — y quien la hace no sabe de antemano a
 * qué tienda mirar.
 */
@Injectable()
export class PlatformAuditService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findAll(args: FetchPlatformAuditArgs): Promise<PlatformAuditPaginated> {
    const { page, take, search, action, entityType, dateFrom, dateTo } = args;
    const skip = (page - 1) * take;

    if (dateFrom && dateTo && dateTo < dateFrom) {
      throw new BadRequestException(
        'La fecha final no puede ser anterior a la inicial',
      );
    }

    const params: unknown[] = [];
    const conditions: string[] = ['1 = 1'];

    if (search) {
      params.push(`%${search}%`);
      const ph = `$${params.length}`;
      conditions.push(
        `(a.description ILIKE ${ph} OR a.entity_type ILIKE ${ph})`,
      );
    }
    if (action) {
      params.push(action);
      conditions.push(`a.action = $${params.length}`);
    }
    if (args.actorType) {
      params.push(args.actorType);
      conditions.push(`a.actor_type = $${params.length}`);
    }
    if (entityType) {
      params.push(entityType);
      conditions.push(`a.entity_type = $${params.length}`);
    }
    if (args.userUuid) {
      params.push(args.userUuid);
      conditions.push(`u.uuid = $${params.length}`);
    }
    if (args.storeUuid) {
      params.push(args.storeUuid);
      conditions.push(`s.uuid = $${params.length}`);
    }
    if (dateFrom) {
      params.push(dateFrom);
      conditions.push(`a.created_at >= $${params.length}::date`);
    }
    if (dateTo) {
      params.push(dateTo);
      // Un día más para incluir el final entero: `created_at` es timestamp.
      conditions.push(
        `a.created_at < ($${params.length}::date + INTERVAL '1 day')`,
      );
    }

    const joins = `
        FROM audit_logs a
        LEFT JOIN users u ON u.id = a.user_id
        LEFT JOIN stores s ON s.id = a.store_id
        LEFT JOIN store_branches sb ON sb.id = a.store_branch_id`;
    const where = `WHERE ${conditions.join('\n         AND ')}`;

    const countRows: { total: string }[] = await this.dataSource.query(
      `SELECT COUNT(*)::bigint AS total ${joins} ${where}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);

    params.push(take, skip);
    const rows: AuditRow[] = await this.dataSource.query(
      `
      SELECT a.uuid, a.action, a.actor_type, a.entity_type, a.entity_id,
             a.description, a.ip_address, a.created_at,
             u.uuid AS user_uuid,
             TRIM(COALESCE(u.firstname, '') || ' ' || COALESCE(u.lastname, '')) AS user_name,
             u.email AS user_email,
             s.uuid AS store_uuid, s.name AS store_name,
             sb.name AS branch_name,
             COALESCE(ch.total, 0) AS change_count
        ${joins}
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS total
            FROM audit_log_changes c
           WHERE c.audit_log_id = a.id
        ) ch ON TRUE
        ${where}
       ORDER BY a.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}
      `,
      params,
    );

    const lastPage = Math.ceil(total / take) || 1;

    return {
      data: rows.map((r) => this.toRow(r)),
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /** Una entrada con su diff campo a campo. */
  async findOne(uuid: string): Promise<PlatformAuditDetail> {
    const rows: AuditRow[] = await this.dataSource.query(
      `
      SELECT a.uuid, a.action, a.actor_type, a.entity_type, a.entity_id,
             a.description, a.ip_address, a.created_at,
             a.user_agent, a.request_id, a.metadata,
             u.uuid AS user_uuid,
             TRIM(COALESCE(u.firstname, '') || ' ' || COALESCE(u.lastname, '')) AS user_name,
             u.email AS user_email,
             s.uuid AS store_uuid, s.name AS store_name,
             sb.name AS branch_name,
             (SELECT COUNT(*)::int FROM audit_log_changes c
               WHERE c.audit_log_id = a.id) AS change_count
        FROM audit_logs a
        LEFT JOIN users u ON u.id = a.user_id
        LEFT JOIN stores s ON s.id = a.store_id
        LEFT JOIN store_branches sb ON sb.id = a.store_branch_id
       WHERE a.uuid = $1
      `,
      [uuid],
    );

    const row = rows[0];
    if (!row) throw new NotFoundException(`Registro ${uuid} no encontrado`);

    const changes: AuditChangeRow[] = await this.dataSource.query(
      `
      SELECT c.field_name AS "fieldName",
             c.old_value  AS "oldValue",
             c.new_value  AS "newValue"
        FROM audit_log_changes c
        JOIN audit_logs a ON a.id = c.audit_log_id
       WHERE a.uuid = $1
       ORDER BY c.field_name
      `,
      [uuid],
    );

    return {
      ...this.toRow(row),
      changes,
      userAgent: row.user_agent ?? null,
      requestId: row.request_id ?? null,
      metadata: row.metadata ?? null,
    };
  }

  /**
   * Los tipos de entidad que aparecen en el registro.
   *
   * Se leen de los propios datos y no de una lista fija: el filtro solo debe
   * ofrecer lo que de verdad hay, o serían opciones que no devuelven nada.
   */
  async findEntityTypes(): Promise<string[]> {
    const rows: { entity_type: string }[] = await this.dataSource.query(`
      SELECT DISTINCT entity_type FROM audit_logs ORDER BY entity_type
    `);
    return rows.map((r) => r.entity_type);
  }

  /**
   * Las acciones que aparecen en el registro.
   *
   * El enum tiene veinticuatro; ofrecerlas todas en un filtro llena el
   * desplegable de opciones que devuelven cero. Se leen de los datos, igual
   * que los tipos de entidad.
   */
  async findActions(): Promise<AuditAction[]> {
    const rows: { action: AuditAction }[] = await this.dataSource.query(`
      SELECT DISTINCT action FROM audit_logs ORDER BY action
    `);
    return rows.map((r) => r.action);
  }

  private toRow(r: AuditRow): PlatformAuditRow {
    return {
      uuid: r.uuid,
      action: r.action,
      actorType: r.actor_type,
      entityType: r.entity_type,
      entityId: r.entity_id,
      description: r.description,
      userUuid: r.user_uuid,
      // El TRIM deja cadena vacía si el usuario no tiene nombre; se normaliza
      // a nulo para que el cliente no pinte un espacio en blanco.
      userName: r.user_name?.trim() ? r.user_name.trim() : null,
      userEmail: r.user_email,
      storeUuid: r.store_uuid,
      storeName: r.store_name,
      branchName: r.branch_name,
      ipAddress: r.ip_address,
      createdAt: new Date(r.created_at).toISOString(),
      changeCount: Number(r.change_count),
    };
  }
}
