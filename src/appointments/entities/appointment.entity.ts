import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Customer } from '../../customers/entities/customer.entity';
import { Employee } from '../../employees/entities/employee.entity';
import { Sale } from '../../sales/entities/sale.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import {
  AppointmentPaymentStatus,
  AppointmentSource,
  AppointmentStatus,
} from '../../utils/enums';
import { AppointmentService } from './appointment-service.entity';

/**
 * Cita agendada (tabla `appointments`).
 * Registra la reserva de uno o más servicios para un cliente en una sucursal,
 * con su ciclo de vida (agendada → confirmada → en progreso → completada…),
 * snapshots del cliente y vínculo opcional a la venta generada.
 * El número de cita es único por sucursal.
 */
@Entity({ name: 'appointments' })
@Index(['storeBranchId', 'appointmentNumber'], { unique: true })
@ObjectType()
export class Appointment {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la cita. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria de la cita. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde se atenderá la cita. */
  @ManyToOne(() => StoreBranch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  @Column({ name: 'customer_id', type: 'bigint', nullable: true })
  @HideField()
  customerId?: number;

  /** Cliente que reservó la cita. */
  @ManyToOne(() => Customer, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'customer_id' })
  @Field(() => Customer, { nullable: true })
  customer?: Relation<Customer>;

  @Column({ name: 'employee_id', type: 'bigint', nullable: true })
  @HideField()
  employeeId?: number;

  /** Empleado asignado para atender la cita. */
  @ManyToOne(() => Employee, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee, { nullable: true })
  employee?: Relation<Employee>;

  /** FK (no `_id`) al usuario que creó la cita. */
  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que creó la cita. */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  createdByUser: Relation<User>;

  @Column({ name: 'sale_id', type: 'bigint', nullable: true })
  @HideField()
  saleId?: number;

  /** Venta generada a partir de la cita. */
  @ManyToOne(() => Sale, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sale_id' })
  @Field(() => Sale, { nullable: true })
  sale?: Relation<Sale>;

  /** Número de cita (único por sucursal). */
  @Column({ name: 'appointment_number', type: 'varchar', length: 50 })
  @Field(() => String)
  appointmentNumber: string;

  /** Estado actual de la cita. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: AppointmentStatus,
    enumName: 'appointment_status',
    default: AppointmentStatus.SCHEDULED,
  })
  @Field(() => AppointmentStatus)
  status: AppointmentStatus;

  /** Canal por el que se originó la cita. */
  @Column({
    name: 'source',
    type: 'enum',
    enum: AppointmentSource,
    enumName: 'appointment_source',
    default: AppointmentSource.MANUAL,
  })
  @Field(() => AppointmentSource)
  source: AppointmentSource;

  /** Estado de pago de la cita. */
  @Column({
    name: 'payment_status',
    type: 'enum',
    enum: AppointmentPaymentStatus,
    enumName: 'appointment_payment_status',
    default: AppointmentPaymentStatus.UNPAID,
  })
  @Field(() => AppointmentPaymentStatus)
  paymentStatus: AppointmentPaymentStatus;

  /** Inicio programado de la cita. */
  @Column({ name: 'scheduled_start', type: 'timestamptz' })
  @Field(() => Date)
  scheduledStart: Date;

  /** Fin programado de la cita. */
  @Column({ name: 'scheduled_end', type: 'timestamptz' })
  @Field(() => Date)
  scheduledEnd: Date;

  /** Snapshot del nombre del cliente al momento de agendar. */
  @Column({
    name: 'customer_name_snapshot',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  customerNameSnapshot?: string;

  /** Snapshot del teléfono del cliente al momento de agendar. */
  @Column({
    name: 'customer_phone_snapshot',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  customerPhoneSnapshot?: string;

  /** Notas de la cita. */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  /** Motivo de cancelación. */
  @Column({ name: 'cancellation_reason', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  cancellationReason?: string;

  /** Momento en que la cita fue confirmada. */
  @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  confirmedAt?: Date;

  /** Momento en que la cita inició. */
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  startedAt?: Date;

  /** Momento en que la cita se completó. */
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  completedAt?: Date;

  /** Momento en que la cita fue cancelada. */
  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  cancelledAt?: Date;

  /** Servicios incluidos en la cita. */
  @OneToMany(() => AppointmentService, (service) => service.appointment)
  @Field(() => [AppointmentService], { nullable: true })
  services?: Relation<AppointmentService>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
