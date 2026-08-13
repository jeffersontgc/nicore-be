import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Employee } from '../../employees/entities/employee.entity';
import { Sale } from './sale.entity';

/**
 * Vendedor asociado a una venta.
 * Permite repartir la venta entre varios empleados con porcentaje de asignación.
 */
@Entity({ name: 'sale_sellers' })
@ObjectType()
@Index(['saleId', 'employeeId'], { unique: true })
export class SaleSeller {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'sale_id', type: 'bigint' })
  @HideField()
  saleId: number;

  /** Venta a la que se asocia el vendedor */
  @ManyToOne(() => Sale, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_id' })
  @Field(() => Sale)
  sale: Relation<Sale>;

  @Column({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado vendedor */
  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  /** Indica si es el vendedor principal de la venta */
  @Column({ name: 'is_primary', type: 'boolean', default: false })
  @Field(() => Boolean)
  isPrimary: boolean;

  /** Porcentaje de la venta asignado al vendedor */
  @Column({
    name: 'allocation_percentage',
    type: 'numeric',
    precision: 7,
    scale: 4,
    default: 100,
  })
  @Field(() => Float)
  allocationPercentage: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
