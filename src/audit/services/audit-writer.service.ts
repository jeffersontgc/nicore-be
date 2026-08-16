import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { AuditAction, AuditActorType } from '../../utils/enums';
import type { RequestInfo } from '../decorators/request-info.decorator';
import { AuditLog } from '../entities/audit-log.entity';
import { AuditLogChange } from '../entities/audit-log-change.entity';

/** Un campo que cambió, para el diff. */
export interface AuditChange {
  fieldName: string;
  oldValue?: string | null;
  newValue?: string | null;
}

export interface AuditEntry {
  action: AuditAction;
  /** De dónde vino la petición. Lo aporta el decorador `@ReqInfo()`. */
  request?: RequestInfo;
  /** Tabla afectada: `stores`, `store_subscriptions`, `platform_charges`… */
  entityType: string;
  /** uuid público de lo afectado. */
  entityId?: string | null;
  /** En una frase y para leerla: "Suspendió Pulpería La Esquina". */
  description?: string;
  userId?: number | null;
  storeId?: number | null;
  changes?: AuditChange[];
}

/**
 * Escribe el registro de auditoría.
 *
 * Existe porque la tabla estaba y nadie la llenaba: la pantalla de auditoría
 * podía consultarse pero salía vacía para siempre. Se registran las acciones de
 * plataforma —suspender, cobrar, dar de alta, cambiar una plantilla—, que son
 * justo las que hay que poder explicar después.
 *
 * **Se escribe dentro de la transacción de quien llama** cuando se le pasa el
 * `manager`. En una operación de dinero, el rastro y el hecho tienen que
 * cuadrar: un pago que se registró pero cuya auditoría falló deja un cobro que
 * nadie sabe quién hizo.
 *
 * Fuera de transacción **no tumba la operación**: si el registro falla, se
 * anota en el log del servidor y se sigue. Perder una línea de auditoría es
 * malo; perder la suspensión que el superadministrador acaba de decidir,
 * peor.
 */
@Injectable()
export class AuditWriterService {
  private readonly logger = new Logger(AuditWriterService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async record(entry: AuditEntry, manager?: EntityManager): Promise<void> {
    const em = manager ?? this.dataSource.manager;

    try {
      const log = await em.getRepository(AuditLog).save(
        em.getRepository(AuditLog).create({
          uuid: uuidv4(),
          action: entry.action,
          // Es personal de Nicore actuando sobre la plataforma, no el propio
          // sistema: `SYSTEM` queda para lo que dispara un proceso.
          actorType: AuditActorType.USER,
          entityType: entry.entityType,
          entityId: entry.entityId ?? undefined,
          description: entry.description,
          userId: entry.userId ?? undefined,
          storeId: entry.storeId ?? undefined,
          ipAddress: entry.request?.ipAddress,
          userAgent: entry.request?.userAgent,
          requestId: entry.request?.requestId,
        }),
      );

      if (entry.changes?.length) {
        await em.getRepository(AuditLogChange).save(
          entry.changes.map((c) =>
            em.getRepository(AuditLogChange).create({
              auditLogId: log.id,
              fieldName: c.fieldName,
              oldValue: c.oldValue ?? undefined,
              newValue: c.newValue ?? undefined,
            }),
          ),
        );
      }
    } catch (error) {
      // Dentro de una transacción hay que dejar que reviente: si no, el
      // `catch` se traga el fallo y la transacción sigue con una escritura
      // rota que después no cuadra.
      if (manager) throw error;

      this.logger.error(
        `No se pudo registrar la auditoría de ${entry.action} sobre ${entry.entityType}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
