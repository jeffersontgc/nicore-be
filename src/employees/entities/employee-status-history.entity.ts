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
import { Employee } from './employee.entity';

/**
 * Historial de cambios de estado de un empleado (tabla `employee_status_history`).
 */
@Entity({ name: 'employee_status_history' })
@ObjectType()
export class EmployeeStatusHistory {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado al que corresponde el cambio de estado. */
  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  /** Estado anterior. */
  @Column({ name: 'old_status', type: 'varchar', length: 50, nullable: true })
  @Field(() => String, { nullable: true })
  oldStatus?: string;

  /** Estado nuevo. */
  @Column({ name: 'new_status', type: 'varchar', length: 50 })
  @Field(() => String)
  newStatus: string;

  /** Motivo del cambio. */
  @Column({ name: 'reason', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  reason?: string;

  @Column({ name: 'changed_by', type: 'bigint', nullable: true })
  @HideField()
  changedBy?: number;

  /** Usuario que realizó el cambio. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'changed_by' })
  @Field(() => User, { nullable: true })
  changedByUser?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
