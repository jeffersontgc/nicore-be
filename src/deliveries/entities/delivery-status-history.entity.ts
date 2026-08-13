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
import { User } from '../../users/entities/user.entity';
import { DeliveryStatus } from '../../utils/enums';
import { Delivery } from './delivery.entity';

/**
 * Historial de cambios de estado de una entrega
 * (tabla `delivery_status_history`). Registra cada transición de estado,
 * el motivo y el usuario que la realizó.
 */
@Entity({ name: 'delivery_status_history' })
@ObjectType()
export class DeliveryStatusHistory {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'delivery_id', type: 'bigint' })
  @HideField()
  deliveryId: number;

  /** Entrega a la que pertenece el registro de historial. */
  @ManyToOne(() => Delivery, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'delivery_id' })
  @Field(() => Delivery)
  delivery: Relation<Delivery>;

  /** Estado anterior de la entrega. */
  @Column({
    name: 'old_status',
    type: 'enum',
    enum: DeliveryStatus,
    enumName: 'delivery_status',
    nullable: true,
  })
  @Field(() => DeliveryStatus, { nullable: true })
  oldStatus?: DeliveryStatus;

  /** Nuevo estado de la entrega. */
  @Column({
    name: 'new_status',
    type: 'enum',
    enum: DeliveryStatus,
    enumName: 'delivery_status',
  })
  @Field(() => DeliveryStatus)
  newStatus: DeliveryStatus;

  /** Motivo del cambio de estado. */
  @Column({ name: 'reason', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  reason?: string;

  /** FK (no `_id`) al usuario que realizó el cambio. */
  @Column({ name: 'changed_by', type: 'bigint', nullable: true })
  @HideField()
  changedBy?: number;

  /** Usuario que realizó el cambio de estado. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'changed_by' })
  @Field(() => User, { nullable: true })
  changedByUser?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
