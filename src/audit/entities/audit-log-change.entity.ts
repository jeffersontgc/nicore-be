import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { AuditLog } from './audit-log.entity';

/**
 * Cambio individual de un registro de auditoría (tabla `audit_log_changes`).
 * Guarda el valor anterior y el nuevo de un campo modificado.
 */
@Entity({ name: 'audit_log_changes' })
@ObjectType()
export class AuditLogChange {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK al registro de auditoría padre. */
  @Column({ name: 'audit_log_id', type: 'bigint' })
  @HideField()
  auditLogId: number;

  /** Registro de auditoría al que pertenece este cambio. */
  @ManyToOne(() => AuditLog, (auditLog) => auditLog.changes, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'audit_log_id' })
  @HideField()
  auditLog: Relation<AuditLog>;

  /** Nombre del campo modificado. */
  @Column({ name: 'field_name', type: 'varchar', length: 150 })
  @Field(() => String)
  fieldName: string;

  /** Valor anterior del campo. */
  @Column({ name: 'old_value', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  oldValue?: string;

  /** Valor nuevo del campo. */
  @Column({ name: 'new_value', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  newValue?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
