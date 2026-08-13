import { Field, HideField, ObjectType } from '@nestjs/graphql';
import { GraphQLJSON } from 'graphql-scalars';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import {
  NotificationPriority,
  NotificationRecipientType,
  NotificationStatus,
} from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { UserTenant } from '../../users/entities/user-tenant.entity';
import { NotificationTemplate } from './notification-template.entity';

/**
 * Notificación (tabla `notifications`).
 * Registro maestro de un evento notificable: contenido resuelto,
 * prioridad, programación y estado de procesamiento del fan-out.
 */
@Entity({ name: 'notifications' })
@ObjectType()
export class Notification {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la notificación. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint', nullable: true })
  @HideField()
  storeId?: number;

  /** Tienda asociada a la notificación. */
  @ManyToOne(() => Store, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store, { nullable: true })
  store?: Relation<Store>;

  @Column({ name: 'user_tenant_id', type: 'bigint', nullable: true })
  @HideField()
  userTenantId?: number;

  /** Membresía usuario-tenant que originó la notificación. */
  @ManyToOne(() => UserTenant, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_tenant_id' })
  @Field(() => UserTenant, { nullable: true })
  userTenant?: Relation<UserTenant>;

  @Column({ name: 'template_id', type: 'bigint', nullable: true })
  @HideField()
  templateId?: number;

  /** Plantilla usada para generar el contenido. */
  @ManyToOne(() => NotificationTemplate, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'template_id' })
  @Field(() => NotificationTemplate, { nullable: true })
  template?: Relation<NotificationTemplate>;

  /** Tipo de destinatario de la notificación. */
  @Column({
    name: 'recipient_type',
    type: 'enum',
    enum: NotificationRecipientType,
    enumName: 'notification_recipient_type',
    default: NotificationRecipientType.USER,
  })
  @Field(() => NotificationRecipientType)
  recipientType: NotificationRecipientType;

  /** Código del evento que originó la notificación. */
  @Column({ name: 'event_code', type: 'varchar', length: 150, nullable: true })
  @Field(() => String, { nullable: true })
  eventCode?: string;

  /** Prioridad de la notificación. */
  @Column({
    name: 'priority',
    type: 'enum',
    enum: NotificationPriority,
    enumName: 'notification_priority',
    default: NotificationPriority.NORMAL,
  })
  @Field(() => NotificationPriority)
  priority: NotificationPriority;

  /** Título resuelto de la notificación. */
  @Column({ name: 'title', type: 'varchar', length: 500, nullable: true })
  @Field(() => String, { nullable: true })
  title?: string;

  /** Cuerpo resuelto de la notificación. */
  @Column({ name: 'body', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  body?: string;

  /** URL de acción asociada. */
  @Column({
    name: 'action_url',
    type: 'varchar',
    length: 1000,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  actionUrl?: string;

  /** Tipo de entidad de negocio relacionada (referencia polimórfica). */
  @Column({
    name: 'entity_type',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  entityType?: string;

  /** Identificador de la entidad de negocio relacionada. */
  @Column({ name: 'entity_id', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  entityId?: string;

  /** Metadatos adicionales de la notificación. */
  @Column({ type: 'jsonb', nullable: true })
  @Field(() => GraphQLJSON, { nullable: true })
  metadata?: Record<string, any>;

  /** Fecha programada de envío. */
  @Column({ name: 'scheduled_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  scheduledAt?: Date;

  /** Estado de procesamiento de la notificación. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: NotificationStatus,
    enumName: 'notification_status',
    default: NotificationStatus.PENDING,
  })
  @Field(() => NotificationStatus)
  status: NotificationStatus;

  /** Fecha en que se completó el procesamiento (fan-out). */
  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  processedAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
