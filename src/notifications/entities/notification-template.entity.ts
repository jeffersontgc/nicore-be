import { Field, HideField, ObjectType } from '@nestjs/graphql';
import { GraphQLJSON } from 'graphql-scalars';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { NotificationChannel } from '../../utils/enums';

/**
 * Plantilla de notificación (tabla `notification_templates`).
 * Define el contenido reutilizable (asunto, título, cuerpo y URL de acción)
 * para un canal específico, con variables interpolables.
 */
@Entity({ name: 'notification_templates' })
@ObjectType()
export class NotificationTemplate {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la plantilla. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** Código único de la plantilla (ej. `SALE_COMPLETED_EMAIL`). */
  @Column({ name: 'code', type: 'varchar', length: 150, unique: true })
  @Field(() => String)
  code: string;

  /** Nombre descriptivo de la plantilla. */
  @Column({ name: 'name', type: 'varchar', length: 255 })
  @Field(() => String)
  name: string;

  /** Descripción de la plantilla. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Canal para el que aplica la plantilla. */
  @Column({
    name: 'channel',
    type: 'enum',
    enum: NotificationChannel,
    enumName: 'notification_channel',
  })
  @Field(() => NotificationChannel)
  channel: NotificationChannel;

  /** Plantilla del asunto (canales tipo email). */
  @Column({ name: 'subject_template', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  subjectTemplate?: string;

  /** Plantilla del título. */
  @Column({ name: 'title_template', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  titleTemplate?: string;

  /** Plantilla del cuerpo del mensaje. */
  @Column({ name: 'body_template', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  bodyTemplate?: string;

  /** Plantilla de la URL de acción. */
  @Column({
    name: 'action_url_template',
    type: 'varchar',
    length: 1000,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  actionUrlTemplate?: string;

  /** Variables disponibles para interpolar en la plantilla. */
  @Column({ type: 'jsonb', nullable: true })
  @Field(() => GraphQLJSON, { nullable: true })
  variables?: Record<string, any>;

  /** Indica si es una plantilla de sistema (no editable por el usuario). */
  @Column({ name: 'is_system', type: 'boolean', default: false })
  @Field(() => Boolean)
  isSystem: boolean;

  /** Indica si la plantilla está activa. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
