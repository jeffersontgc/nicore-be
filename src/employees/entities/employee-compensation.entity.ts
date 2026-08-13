import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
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
 * Compensación económica de un empleado (tabla `employee_compensation`):
 * bonos, comisiones fijas, ajustes salariales, etc., con vigencia por fechas.
 */
@Entity({ name: 'employee_compensation' })
@ObjectType()
export class EmployeeCompensation {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la compensación. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado que recibe la compensación. */
  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  /** Tipo de compensación (ej. SALARY, BONUS, COMMISSION). */
  @Column({ name: 'compensation_type', type: 'varchar', length: 50 })
  @Field(() => String)
  compensationType: string;

  /** Monto de la compensación. */
  @Column({ name: 'amount', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  amount: number;

  /** Código de moneda ISO 4217. */
  @Column({ name: 'currency_code', type: 'varchar', length: 3 })
  @Field(() => String)
  currencyCode: string;

  /** Fecha desde la que aplica. */
  @Column({ name: 'effective_from', type: 'date' })
  @Field(() => String)
  effectiveFrom: string;

  /** Fecha hasta la que aplica. */
  @Column({ name: 'effective_to', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  effectiveTo?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
