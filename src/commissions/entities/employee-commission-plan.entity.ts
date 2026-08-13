import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Employee } from '../../employees/entities/employee.entity';
import { CommissionPlan } from './commission-plan.entity';

/**
 * Asignación de un plan de comisiones a un empleado, con su vigencia.
 * Tabla de unión sin uuid propio: no expone identificador público.
 */
@Entity({ name: 'employee_commission_plans' })
@ObjectType()
export class EmployeeCommissionPlan {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK al empleado asignado. */
  @Column({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado al que se asigna el plan. */
  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  /** FK al plan de comisiones asignado. */
  @Column({ name: 'commission_plan_id', type: 'bigint' })
  @HideField()
  commissionPlanId: number;

  /** Plan de comisiones asignado al empleado. */
  @ManyToOne(() => CommissionPlan, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'commission_plan_id' })
  @Field(() => CommissionPlan)
  commissionPlan: Relation<CommissionPlan>;

  /** Fecha desde la que la asignación es válida. */
  @Column({ name: 'valid_from', type: 'date' })
  @Field(() => String)
  validFrom: string;

  /** Fecha hasta la que la asignación es válida (null = indefinida). */
  @Column({ name: 'valid_to', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  validTo?: string;

  /** Indica si la asignación está activa. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;
}
