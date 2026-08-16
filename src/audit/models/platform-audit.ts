import { Field, Int, ObjectType } from '@nestjs/graphql';
import { GraphQLJSON } from 'graphql-scalars';
import { AuditAction, AuditActorType } from '../../utils/enums';

/** Un cambio campo a campo dentro de un registro de auditoría. */
@ObjectType()
export class AuditChangeRow {
  @Field(() => String) fieldName: string;
  @Field(() => String, { nullable: true }) oldValue?: string | null;
  @Field(() => String, { nullable: true }) newValue?: string | null;
}

/**
 * Una línea del registro de auditoría de plataforma.
 *
 * Modelo propio y no la entidad `AuditLog` porque lo que se lee es **quién
 * hizo qué y sobre quién**: con la entidad harían falta dos relaciones por fila
 * —usuario y tienda— para poner nombres a dos ids.
 */
@ObjectType()
export class PlatformAuditRow {
  @Field(() => String) uuid: string;
  @Field(() => AuditAction) action: AuditAction;
  @Field(() => AuditActorType) actorType: AuditActorType;
  @Field(() => String) entityType: string;
  @Field(() => String, { nullable: true }) entityId?: string | null;
  @Field(() => String, { nullable: true }) description?: string | null;

  /** Quién lo hizo. Nulo si lo hizo el sistema. */
  @Field(() => String, { nullable: true }) userUuid?: string | null;
  @Field(() => String, { nullable: true }) userName?: string | null;
  @Field(() => String, { nullable: true }) userEmail?: string | null;

  /** Sobre qué tienda. Nulo en acciones que no son de una tienda concreta. */
  @Field(() => String, { nullable: true }) storeUuid?: string | null;
  @Field(() => String, { nullable: true }) storeName?: string | null;
  /** Sucursal, cuando la acción ocurrió en una concreta. */
  @Field(() => String, { nullable: true }) branchName?: string | null;

  @Field(() => String, { nullable: true }) ipAddress?: string | null;
  @Field(() => String) createdAt: string;

  /** Cuántos campos cambiaron. El detalle se pide aparte. */
  @Field(() => Int) changeCount: number;
}

@ObjectType()
export class PlatformAuditPaginated {
  @Field(() => [PlatformAuditRow]) data: PlatformAuditRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}

/**
 * El detalle: la línea, el diff y el rastro técnico.
 *
 * `userAgent`, `requestId` y `metadata` no van en el listado porque ahí serían
 * ruido —una columna de cadenas de navegador no se lee—, pero sí aquí: son lo
 * que permite reconstruir una acción concreta cuando hay que explicarla.
 */
@ObjectType()
export class PlatformAuditDetail extends PlatformAuditRow {
  @Field(() => [AuditChangeRow]) changes: AuditChangeRow[];

  /** Desde qué navegador o cliente se hizo. */
  @Field(() => String, { nullable: true }) userAgent?: string | null;
  /**
   * Identificador de la petición. Sirve para cruzar esta acción con las líneas
   * del log del servidor cuando algo no cuadra.
   */
  @Field(() => String, { nullable: true }) requestId?: string | null;
  /** Lo que la operación quiso dejar anotado y no cabe en un campo fijo. */
  @Field(() => GraphQLJSON, { nullable: true })
  metadata?: Record<string, unknown> | null;
}
