import { Field, HideField, Int, ObjectType } from '@nestjs/graphql';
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
  NotificationChannel,
  NotificationDeliveryStatus,
} from '../../utils/enums';
import { Notification } from './notification.entity';
import { NotificationRecipient } from './notification-recipient.entity';

/**
 * Entrega de notificación por canal (tabla `notification_deliveries`).
 * Una fila por combinación destinatario/canal, con el estado del envío,
 * proveedor utilizado y marcas de tiempo del ciclo de vida.
 */
@Entity({ name: 'notification_deliveries' })
@ObjectType()
export class NotificationDelivery {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la entrega. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'notification_id', type: 'bigint' })
  @HideField()
  notificationId: number;

  /** Notificación asociada a la entrega. */
  @ManyToOne(() => Notification, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'notification_id' })
  @Field(() => Notification)
  notification: Relation<Notification>;

  @Column({ name: 'recipient_id', type: 'bigint' })
  @HideField()
  recipientId: number;

  /** Destinatario al que corresponde la entrega. */
  @ManyToOne(() => NotificationRecipient, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'recipient_id' })
  @Field(() => NotificationRecipient)
  recipient: Relation<NotificationRecipient>;

  /** Canal por el que se realiza la entrega. */
  @Column({
    name: 'channel',
    type: 'enum',
    enum: NotificationChannel,
    enumName: 'notification_channel',
  })
  @Field(() => NotificationChannel)
  channel: NotificationChannel;

  /** Estado actual de la entrega. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: NotificationDeliveryStatus,
    enumName: 'notification_delivery_status',
    default: NotificationDeliveryStatus.PENDING,
  })
  @Field(() => NotificationDeliveryStatus)
  status: NotificationDeliveryStatus;

  /** Proveedor utilizado (ej. SES, Twilio, FCM). */
  @Column({ name: 'provider', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  provider?: string;

  /** Identificador del mensaje asignado por el proveedor. */
  @Column({
    name: 'provider_message_id',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  providerMessageId?: string;

  /** Destino de la entrega (email, teléfono, token de dispositivo…). */
  @Column({
    name: 'destination',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  destination?: string;

  /** Número de intentos realizados. */
  @Column({ name: 'attempt_count', type: 'integer', default: 0 })
  @Field(() => Int)
  attemptCount: number;

  /** Código del último error. */
  @Column({ name: 'error_code', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  errorCode?: string;

  /** Mensaje del último error. */
  @Column({ name: 'error_message', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  errorMessage?: string;

  /** Fecha de encolado. */
  @Column({ name: 'queued_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  queuedAt?: Date;

  /** Fecha de envío al proveedor. */
  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  sentAt?: Date;

  /** Fecha de confirmación de entrega. */
  @Column({ name: 'delivered_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  deliveredAt?: Date;

  /** Fecha del fallo definitivo. */
  @Column({ name: 'failed_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  failedAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
