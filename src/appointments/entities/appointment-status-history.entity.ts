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
import { AppointmentStatus } from '../../utils/enums';
import { Appointment } from './appointment.entity';

/**
 * Historial de cambios de estado de una cita
 * (tabla `appointment_status_history`). Registra cada transición de estado,
 * el motivo y el usuario que la realizó.
 */
@Entity({ name: 'appointment_status_history' })
@ObjectType()
export class AppointmentStatusHistory {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'appointment_id', type: 'bigint' })
  @HideField()
  appointmentId: number;

  /** Cita a la que pertenece el registro de historial. */
  @ManyToOne(() => Appointment, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'appointment_id' })
  @Field(() => Appointment)
  appointment: Relation<Appointment>;

  /** Estado anterior de la cita. */
  @Column({
    name: 'old_status',
    type: 'enum',
    enum: AppointmentStatus,
    enumName: 'appointment_status',
    nullable: true,
  })
  @Field(() => AppointmentStatus, { nullable: true })
  oldStatus?: AppointmentStatus;

  /** Nuevo estado de la cita. */
  @Column({
    name: 'new_status',
    type: 'enum',
    enum: AppointmentStatus,
    enumName: 'appointment_status',
  })
  @Field(() => AppointmentStatus)
  newStatus: AppointmentStatus;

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
