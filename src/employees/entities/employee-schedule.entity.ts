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
import { Employee } from './employee.entity';

/**
 * Horario semanal de un empleado (tabla `employee_schedules`).
 * Una fila por día de la semana con horas de entrada, salida y descanso.
 */
@Entity({ name: 'employee_schedules' })
@ObjectType()
export class EmployeeSchedule {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado dueño del horario. */
  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  /** Día de la semana (0-6). */
  @Column({ name: 'day_of_week', type: 'smallint' })
  @Field(() => Int)
  dayOfWeek: number;

  /** Hora de entrada. */
  @Column({ name: 'start_time', type: 'time', nullable: true })
  @Field(() => String, { nullable: true })
  startTime?: string;

  /** Hora de salida. */
  @Column({ name: 'end_time', type: 'time', nullable: true })
  @Field(() => String, { nullable: true })
  endTime?: string;

  /** Hora de inicio del descanso. */
  @Column({ name: 'break_start_time', type: 'time', nullable: true })
  @Field(() => String, { nullable: true })
  breakStartTime?: string;

  /** Hora de fin del descanso. */
  @Column({ name: 'break_end_time', type: 'time', nullable: true })
  @Field(() => String, { nullable: true })
  breakEndTime?: string;

  /** Indica si es día libre. */
  @Column({ name: 'is_day_off', type: 'boolean', default: false })
  @Field(() => Boolean)
  isDayOff: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
