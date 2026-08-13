import { Field, HideField, Int, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { Employee } from '../../employees/entities/employee.entity';
import { Service } from './service.entity';

/**
 * Tabla de unión empleado ↔ servicio (tabla `employee_services`).
 * Define qué servicios puede ejecutar cada empleado, con duración
 * personalizada opcional. PK compuesta (employee_id, service_id).
 */
@Entity({ name: 'employee_services' })
@ObjectType()
export class EmployeeService {
  /** Parte de la PK compuesta: FK al empleado (nunca se expone en GraphQL). */
  @PrimaryColumn({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Parte de la PK compuesta: FK al servicio (nunca se expone en GraphQL). */
  @PrimaryColumn({ name: 'service_id', type: 'bigint' })
  @HideField()
  serviceId: number;

  /** Empleado que puede ejecutar el servicio. */
  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  /** Servicio que el empleado puede ejecutar. */
  @ManyToOne(() => Service, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'service_id' })
  @Field(() => Service)
  service: Relation<Service>;

  /** Duración personalizada (en minutos) para este empleado. */
  @Column({ name: 'custom_duration_minutes', type: 'integer', nullable: true })
  @Field(() => Int, { nullable: true })
  customDurationMinutes?: number;

  /** Indica si el servicio es el principal del empleado. */
  @Column({ name: 'is_primary', type: 'boolean', default: false })
  @Field(() => Boolean)
  isPrimary: boolean;

  /** Indica si la asignación está activa. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
