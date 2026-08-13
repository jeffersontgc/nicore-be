import { Field, HideField, Int, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { NotificationDeliveryStatus } from '../../utils/enums';
import { NotificationDelivery } from './notification-delivery.entity';

/**
 * Intento de entrega (tabla `notification_delivery_attempts`).
 * Historial inmutable de cada intento realizado para una entrega,
 * con el resultado reportado por el proveedor.
 */
@Entity({ name: 'notification_delivery_attempts' })
@ObjectType()
export class NotificationDeliveryAttempt {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'delivery_id', type: 'bigint' })
  @HideField()
  deliveryId: number;

  /** Entrega a la que pertenece el intento. */
  @ManyToOne(() => NotificationDelivery, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'delivery_id' })
  @Field(() => NotificationDelivery)
  delivery: Relation<NotificationDelivery>;

  /** Número correlativo del intento. */
  @Column({ name: 'attempt_number', type: 'integer' })
  @Field(() => Int)
  attemptNumber: number;

  /** Resultado del intento. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: NotificationDeliveryStatus,
    enumName: 'notification_delivery_status',
  })
  @Field(() => NotificationDeliveryStatus)
  status: NotificationDeliveryStatus;

  /** Proveedor utilizado en el intento. */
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

  /** Código del error del intento. */
  @Column({ name: 'error_code', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  errorCode?: string;

  /** Mensaje del error del intento. */
  @Column({ name: 'error_message', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  errorMessage?: string;

  /** Fecha en que se realizó el intento (creación de la fila). */
  @CreateDateColumn({ name: 'attempted_at', type: 'timestamptz' })
  @Field(() => Date)
  attemptedAt: Date;
}
