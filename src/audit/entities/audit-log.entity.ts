import { Field, HideField, ObjectType } from '@nestjs/graphql';
import { GraphQLJSON } from 'graphql-scalars';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { AuditAction, AuditActorType } from '../../utils/enums';
import { AuditLogChange } from './audit-log-change.entity';

/**
 * Registro de auditoría (tabla `audit_logs`). Documenta cada acción relevante
 * realizada en el sistema: quién la ejecutó, sobre qué entidad y con qué
 * contexto de petición (IP, user agent, request id, metadatos).
 */
@Entity({ name: 'audit_logs' })
@ObjectType()
export class AuditLog {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del registro de auditoría. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda donde ocurrió la acción. */
  @Column({ name: 'store_id', type: 'bigint', nullable: true })
  @HideField()
  storeId?: number;

  /** Tienda donde ocurrió la acción. */
  @ManyToOne(() => Store, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store, { nullable: true })
  store?: Relation<Store>;

  /** FK a la sucursal donde ocurrió la acción. */
  @Column({ name: 'store_branch_id', type: 'bigint', nullable: true })
  @HideField()
  storeBranchId?: number;

  /** Sucursal donde ocurrió la acción. */
  @ManyToOne(() => StoreBranch, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch, { nullable: true })
  storeBranch?: Relation<StoreBranch>;

  /** FK al usuario que ejecutó la acción. */
  @Column({ name: 'user_id', type: 'bigint', nullable: true })
  @HideField()
  userId?: number;

  /** Usuario que ejecutó la acción. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_id' })
  @Field(() => User, { nullable: true })
  user?: Relation<User>;

  /** FK a la membresía usuario-tenant bajo la que se ejecutó la acción. */
  @Column({ name: 'user_tenant_id', type: 'bigint', nullable: true })
  @HideField()
  userTenantId?: number;

  /** Tipo de actor que originó la acción. */
  @Column({
    name: 'actor_type',
    type: 'enum',
    enum: AuditActorType,
    enumName: 'audit_actor_type',
    default: AuditActorType.USER,
  })
  @Field(() => AuditActorType)
  actorType: AuditActorType;

  /** Acción auditada. */
  @Column({
    name: 'action',
    type: 'enum',
    enum: AuditAction,
    enumName: 'audit_action',
  })
  @Field(() => AuditAction)
  action: AuditAction;

  /** Tipo de entidad afectada (referencia polimórfica). */
  @Column({ name: 'entity_type', type: 'varchar', length: 100 })
  @Field(() => String)
  entityType: string;

  /** Identificador de la entidad afectada (referencia polimórfica). */
  @Column({ name: 'entity_id', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  entityId?: string;

  /** Descripción legible de la acción. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Dirección IP desde la que se ejecutó la acción. */
  @Column({ name: 'ip_address', type: 'varchar', length: 64, nullable: true })
  @Field(() => String, { nullable: true })
  ipAddress?: string;

  /** User agent del cliente que ejecutó la acción. */
  @Column({ name: 'user_agent', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  userAgent?: string;

  /** Identificador de la petición (correlación entre servicios). */
  @Column({ name: 'request_id', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  requestId?: string;

  /** Metadatos adicionales de la acción (JSON libre). */
  @Column({ name: 'metadata', type: 'jsonb', nullable: true })
  @Field(() => GraphQLJSON, { nullable: true })
  metadata?: Record<string, unknown>;

  /** Detalle de cambios campo a campo asociados a este registro. */
  @OneToMany(() => AuditLogChange, (change) => change.auditLog)
  @Field(() => [AuditLogChange], { nullable: true })
  changes?: Relation<AuditLogChange>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
