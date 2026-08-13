import { Field, HideField, ObjectType } from '@nestjs/graphql';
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
import { User } from '../../users/entities/user.entity';
import { Employee } from './employee.entity';
import { EmployeeLeaveType } from './employee-leave-type.entity';

/**
 * Licencia o permiso solicitado por un empleado (tabla `employee_leaves`).
 * Incluye el flujo de aprobación (aprobador y fecha).
 */
@Entity({ name: 'employee_leaves' })
@ObjectType()
export class EmployeeLeave {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la licencia. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado que solicita la licencia. */
  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  @Column({ name: 'leave_type_id', type: 'bigint' })
  @HideField()
  leaveTypeId: number;

  /** Tipo de licencia solicitada. */
  @ManyToOne(() => EmployeeLeaveType, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'leave_type_id' })
  @Field(() => EmployeeLeaveType)
  leaveType: Relation<EmployeeLeaveType>;

  /** Fecha de inicio de la licencia. */
  @Column({ name: 'start_date', type: 'date' })
  @Field(() => String)
  startDate: string;

  /** Fecha de fin de la licencia. */
  @Column({ name: 'end_date', type: 'date' })
  @Field(() => String)
  endDate: string;

  /** Estado de la solicitud (ej. PENDING, APPROVED, REJECTED). */
  @Column({ name: 'status', type: 'varchar', length: 50, default: 'PENDING' })
  @Field(() => String)
  status: string;

  /** Motivo de la solicitud. */
  @Column({ name: 'reason', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  reason?: string;

  @Column({ name: 'approved_by', type: 'bigint', nullable: true })
  @HideField()
  approvedBy?: number;

  /** Usuario que aprobó la licencia. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'approved_by' })
  @Field(() => User, { nullable: true })
  approvedByUser?: Relation<User>;

  /** Fecha y hora de aprobación. */
  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  approvedAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
