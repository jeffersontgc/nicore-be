import { Field, Int, ObjectType } from '@nestjs/graphql';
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

/** El detalle: la línea más el diff campo a campo. */
@ObjectType()
export class PlatformAuditDetail extends PlatformAuditRow {
  @Field(() => [AuditChangeRow]) changes: AuditChangeRow[];
}
