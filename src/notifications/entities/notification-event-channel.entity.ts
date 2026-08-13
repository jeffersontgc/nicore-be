import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { NotificationChannel } from '../../utils/enums';
import { NotificationEvent } from './notification-event.entity';

/**
 * Canal habilitado para un evento (tabla `notification_event_channels`).
 * Tabla puente evento ↔ canal con PK compuesta (`event_id`, `channel`),
 * indica qué canales aplican al evento y cuáles vienen activos por defecto.
 */
@Entity({ name: 'notification_event_channels' })
@ObjectType()
export class NotificationEventChannel {
  @PrimaryColumn({ name: 'event_id', type: 'bigint' })
  @HideField()
  eventId: number;

  /** Canal habilitado para el evento. */
  @PrimaryColumn({
    name: 'channel',
    type: 'enum',
    enum: NotificationChannel,
    enumName: 'notification_channel',
  })
  @Field(() => NotificationChannel)
  channel: NotificationChannel;

  /** Evento al que pertenece el canal. */
  @ManyToOne(() => NotificationEvent, (event) => event.channels, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'event_id' })
  @Field(() => NotificationEvent)
  event: Relation<NotificationEvent>;

  /** Indica si el canal viene habilitado por defecto para el evento. */
  @Column({ name: 'is_enabled_by_default', type: 'boolean', default: true })
  @Field(() => Boolean)
  isEnabledByDefault: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
