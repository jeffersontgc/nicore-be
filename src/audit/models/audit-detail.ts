import { Field, Int, ObjectType } from '@nestjs/graphql';
import { GraphQLJSON } from 'graphql-scalars';

import { AuditAction, AuditActorType } from '../../utils/enums';

/** Un campo que cambió, con lo que decía antes y lo que dice ahora. */
@ObjectType()
export class AuditDetailChange {
  @Field(() => String) fieldName: string;

  @Field(() => String, { nullable: true }) oldValue?: string | null;

  @Field(() => String, { nullable: true }) newValue?: string | null;
}

/**
 * Otro registro relacionado con este.
 *
 * Se usa para las dos vecindades que dan sentido a un registro suelto: lo que
 * pasó **en la misma petición** y lo que le ha pasado **al mismo registro** a
 * lo largo del tiempo.
 */
@ObjectType()
export class AuditNeighbourRow {
  @Field(() => String) uuid: string;

  @Field(() => AuditAction) action: AuditAction;

  @Field(() => String) entityType: string;

  @Field(() => String, { nullable: true }) entityId?: string | null;

  @Field(() => String, { nullable: true }) description?: string | null;

  @Field(() => String, { nullable: true }) userName?: string | null;

  @Field(() => Int) changeCount: number;

  @Field(() => Date) createdAt: Date;
}

/**
 * Un registro de auditoría, con todo lo que se puede decir de él.
 *
 * Va aparte de `auditLog` —que devuelve la entidad y sus relaciones— porque no
 * es lo mismo: esto es una **pantalla**, y una pantalla de auditoría se abre
 * para contestar «¿qué pasó exactamente y qué más pasó alrededor?». La entidad
 * sola no lo contesta: deja a quien mira con un `store_settings` y una fecha.
 *
 * Lo que añade y por qué:
 *
 * - **`sameRequest`**: lo demás que se escribió en la misma petición. Guardar
 *   la configuración de una tienda puede tocar tres tablas; verlas sueltas en
 *   la lista, con el mismo segundo, no dice que fueron un solo acto.
 * - **`entityHistory`**: qué más le ha pasado a ese mismo registro. Es lo que
 *   convierte «cambió el impuesto» en «cambió el impuesto por tercera vez este
 *   mes», que es la pregunta que trae a alguien a auditoría.
 */
@ObjectType()
export class AuditLogDetail {
  @Field(() => String) uuid: string;

  @Field(() => AuditAction) action: AuditAction;

  @Field(() => AuditActorType) actorType: AuditActorType;

  @Field(() => String) entityType: string;

  @Field(() => String, { nullable: true }) entityId?: string | null;

  @Field(() => String, { nullable: true }) description?: string | null;

  @Field(() => Date) createdAt: Date;

  // ─── Quién ────────────────────────────────────────────────────────────────

  @Field(() => String, { nullable: true }) userUuid?: string | null;

  @Field(() => String, { nullable: true }) userName?: string | null;

  @Field(() => String, { nullable: true }) userEmail?: string | null;

  // ─── Dónde ────────────────────────────────────────────────────────────────

  @Field(() => String, { nullable: true }) storeName?: string | null;

  @Field(() => String, { nullable: true }) branchName?: string | null;

  // ─── Desde dónde ──────────────────────────────────────────────────────────

  @Field(() => String, { nullable: true }) ipAddress?: string | null;

  @Field(() => String, { nullable: true }) userAgent?: string | null;

  /**
   * El identificador de la petición que lo provocó.
   *
   * Es la llave que agrupa `sameRequest`: todo lo escrito en una misma llamada
   * comparte este valor.
   */
  @Field(() => String, { nullable: true }) requestId?: string | null;

  @Field(() => GraphQLJSON, { nullable: true }) metadata?: unknown;

  // ─── El detalle ───────────────────────────────────────────────────────────

  @Field(() => [AuditDetailChange]) changes: AuditDetailChange[];

  @Field(() => Int) changeCount: number;

  @Field(() => [AuditNeighbourRow]) sameRequest: AuditNeighbourRow[];

  @Field(() => [AuditNeighbourRow]) entityHistory: AuditNeighbourRow[];

  /** Cuántas veces se ha tocado este mismo registro, contando esta. */
  @Field(() => Int) entityTouchCount: number;
}
