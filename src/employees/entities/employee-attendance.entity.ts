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
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Employee } from './employee.entity';

/**
 * Registro de asistencia de un empleado (tabla `employee_attendance`).
 * Marca entrada/salida y minutos trabajados por jornada.
 */
@Entity({ name: 'employee_attendance' })
@ObjectType()
export class EmployeeAttendance {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del registro de asistencia. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado al que corresponde la asistencia. */
  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  @Column({ name: 'store_branch_id', type: 'bigint', nullable: true })
  @HideField()
  storeBranchId?: number;

  /** Sucursal donde se registró la asistencia. */
  @ManyToOne(() => StoreBranch, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch, { nullable: true })
  storeBranch?: Relation<StoreBranch>;

  /** Fecha y hora de entrada. */
  @Column({ name: 'check_in', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  checkIn?: Date;

  /** Fecha y hora de salida. */
  @Column({ name: 'check_out', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  checkOut?: Date;

  /** Minutos trabajados. */
  @Column({ name: 'worked_minutes', type: 'integer', nullable: true })
  @Field(() => Int, { nullable: true })
  workedMinutes?: number;

  /** Minutos de horas extra. */
  @Column({ name: 'overtime_minutes', type: 'integer', nullable: true })
  @Field(() => Int, { nullable: true })
  overtimeMinutes?: number;

  /** Estado de la asistencia (ej. PRESENT, ABSENT, LATE). */
  @Column({ name: 'status', type: 'varchar', length: 50, default: 'PRESENT' })
  @Field(() => String)
  status: string;

  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
