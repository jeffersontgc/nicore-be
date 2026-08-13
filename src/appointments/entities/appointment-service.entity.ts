import { Field, Float, HideField, Int, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Appointment } from './appointment.entity';
import { Service } from './service.entity';

/**
 * Línea de servicio de una cita (tabla `appointment_services`).
 * Guarda el snapshot del servicio (nombre, duración, precio) y sus montos
 * de descuento, impuestos y total al momento de agendar.
 */
@Entity({ name: 'appointment_services' })
@ObjectType()
export class AppointmentService {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'appointment_id', type: 'bigint' })
  @HideField()
  appointmentId: number;

  /** Cita a la que pertenece la línea. */
  @ManyToOne(() => Appointment, (appointment) => appointment.services, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'appointment_id' })
  @Field(() => Appointment)
  appointment: Relation<Appointment>;

  @Column({ name: 'service_id', type: 'bigint' })
  @HideField()
  serviceId: number;

  /** Servicio agendado. */
  @ManyToOne(() => Service, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'service_id' })
  @Field(() => Service)
  service: Relation<Service>;

  /** Snapshot del nombre del servicio al momento de agendar. */
  @Column({ name: 'service_name_snapshot', type: 'varchar', length: 255 })
  @Field(() => String)
  serviceNameSnapshot: string;

  /** Duración pactada del servicio en minutos. */
  @Column({ name: 'duration_minutes', type: 'integer' })
  @Field(() => Int)
  durationMinutes: number;

  /** Precio unitario del servicio. */
  @Column({ name: 'unit_price', type: 'numeric', precision: 18, scale: 2 })
  @Field(() => Float)
  unitPrice: number;

  /** Monto de descuento aplicado. */
  @Column({
    name: 'discount_amount',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  discountAmount: number;

  /** Monto de impuestos aplicado. */
  @Column({
    name: 'tax_amount',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  taxAmount: number;

  /** Total de la línea. */
  @Column({ name: 'total', type: 'numeric', precision: 18, scale: 2 })
  @Field(() => Float)
  total: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
