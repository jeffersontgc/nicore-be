import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { NotificationPriority } from '../../utils/enums';
import { NotificationEventChannel } from './notification-event-channel.entity';

/**
 * Catálogo de eventos notificables (tabla `notification_events`).
 * Define cada evento del sistema que puede generar notificaciones,
 * su módulo de origen y su prioridad por defecto.
 */
@Entity({ name: 'notification_events' })
@ObjectType()
export class NotificationEvent {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del evento. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** Código único del evento (ej. `sale.created`). */
  @Column({ name: 'code', type: 'varchar', length: 150, unique: true })
  @Field(() => String)
  code: string;

  /** Nombre legible del evento. */
  @Column({ name: 'name', type: 'varchar', length: 255 })
  @Field(() => String)
  name: string;

  /** Descripción del evento. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Módulo del sistema que origina el evento. */
  @Column({ name: 'module', type: 'varchar', length: 100 })
  @Field(() => String)
  module: string;

  /** Prioridad por defecto de las notificaciones del evento. */
  @Column({
    name: 'default_priority',
    type: 'enum',
    enum: NotificationPriority,
    enumName: 'notification_priority',
    default: NotificationPriority.NORMAL,
  })
  @Field(() => NotificationPriority)
  defaultPriority: NotificationPriority;

  /** Indica si el evento es del sistema (no editable por el usuario). */
  @Column({ name: 'is_system', type: 'boolean', default: false })
  @Field(() => Boolean)
  isSystem: boolean;

  /** Indica si el evento está activo. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  /** Canales habilitados para el evento. */
  @OneToMany(() => NotificationEventChannel, (channel) => channel.event)
  @Field(() => [NotificationEventChannel], { nullable: true })
  channels?: Relation<NotificationEventChannel>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
