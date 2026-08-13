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
import { Employee } from './employee.entity';
import { Position } from './position.entity';

/**
 * Historial de puestos asignados a un empleado (tabla `employee_positions`).
 */
@Entity({ name: 'employee_positions' })
@ObjectType()
export class EmployeePosition {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado asignado al puesto. */
  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  @Column({ name: 'position_id', type: 'bigint' })
  @HideField()
  positionId: number;

  /** Puesto asignado. */
  @ManyToOne(() => Position, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'position_id' })
  @Field(() => Position)
  position: Relation<Position>;

  /** Fecha de inicio en el puesto. */
  @Column({ name: 'start_date', type: 'date' })
  @Field(() => String)
  startDate: string;

  /** Fecha de fin en el puesto. */
  @Column({ name: 'end_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  endDate?: string;

  /** Indica si es el puesto principal del empleado. */
  @Column({ name: 'is_primary', type: 'boolean', default: true })
  @Field(() => Boolean)
  isPrimary: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
