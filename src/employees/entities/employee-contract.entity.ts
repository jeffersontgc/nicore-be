import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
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
import { Employee } from './employee.entity';

/**
 * Contrato laboral de un empleado (tabla `employee_contracts`).
 */
@Entity({ name: 'employee_contracts' })
@ObjectType()
export class EmployeeContract {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del contrato. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado titular del contrato. */
  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  /** Tipo de contrato (ej. FULL_TIME, PART_TIME, TEMPORARY). */
  @Column({ name: 'contract_type', type: 'varchar', length: 50 })
  @Field(() => String)
  contractType: string;

  /** Fecha de inicio del contrato. */
  @Column({ name: 'start_date', type: 'date' })
  @Field(() => String)
  startDate: string;

  /** Fecha de fin del contrato. */
  @Column({ name: 'end_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  endDate?: string;

  /** Salario acordado. */
  @Column({
    name: 'salary',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  salary?: number;

  /** Código de moneda ISO 4217. */
  @Column({ name: 'currency_code', type: 'varchar', length: 3, nullable: true })
  @Field(() => String, { nullable: true })
  currencyCode?: string;

  /** Horas de trabajo semanales. */
  @Column({
    name: 'working_hours',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  workingHours?: number;

  /** Estado del contrato (ej. ACTIVE, ENDED). */
  @Column({ name: 'status', type: 'varchar', length: 50, default: 'ACTIVE' })
  @Field(() => String)
  status: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
