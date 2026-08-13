import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Employee } from './employee.entity';

/**
 * Asignación de un empleado a una sucursal (tabla `employee_branches`).
 * PK compuesta (`employee_id`, `store_branch_id`).
 */
@Entity({ name: 'employee_branches' })
@ObjectType()
export class EmployeeBranch {
  @PrimaryColumn({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado asignado. */
  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  @PrimaryColumn({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal asignada. */
  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** Indica si es la sucursal principal del empleado. */
  @Column({ name: 'is_primary', type: 'boolean', default: false })
  @Field(() => Boolean)
  isPrimary: boolean;

  /** Fecha de inicio de la asignación. */
  @Column({ name: 'start_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  startDate?: string;

  /** Fecha de fin de la asignación. */
  @Column({ name: 'end_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  endDate?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
