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
import { Employee } from '../../employees/entities/employee.entity';
import { SaleItem } from '../../sales/entities/sale-item.entity';
import { Sale } from '../../sales/entities/sale.entity';
import { Store } from '../../stores/entities/store.entity';
import { CommissionStatus } from '../../utils/enums';
import { CommissionRule } from './commission-rule.entity';

/**
 * Asiento de comisión generado para un empleado, normalmente a partir de una
 * venta o de una línea de venta, según la regla de comisión aplicada.
 */
@Entity({ name: 'commission_entries' })
@ObjectType()
export class CommissionEntry {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del asiento de comisión. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda donde se generó la comisión. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda donde se generó la comisión. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK al empleado que gana la comisión. */
  @Column({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado que gana la comisión. */
  @ManyToOne(() => Employee, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  /** FK a la venta que originó la comisión. */
  @Column({ name: 'sale_id', type: 'bigint', nullable: true })
  @HideField()
  saleId?: number;

  /** Venta que originó la comisión. */
  @ManyToOne(() => Sale, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sale_id' })
  @Field(() => Sale, { nullable: true })
  sale?: Relation<Sale>;

  /** FK a la línea de venta que originó la comisión. */
  @Column({ name: 'sale_item_id', type: 'bigint', nullable: true })
  @HideField()
  saleItemId?: number;

  /** Línea de venta que originó la comisión. */
  @ManyToOne(() => SaleItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sale_item_id' })
  @Field(() => SaleItem, { nullable: true })
  saleItem?: Relation<SaleItem>;

  /** FK a la regla de comisión aplicada. */
  @Column({ name: 'commission_rule_id', type: 'bigint', nullable: true })
  @HideField()
  commissionRuleId?: number;

  /** Regla de comisión aplicada para el cálculo. */
  @ManyToOne(() => CommissionRule, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'commission_rule_id' })
  @Field(() => CommissionRule, { nullable: true })
  commissionRule?: Relation<CommissionRule>;

  /** Monto base sobre el que se calculó la comisión. */
  @Column({ name: 'base_amount', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  baseAmount: number;

  /** Tasa aplicada sobre el monto base. */
  @Column({
    name: 'rate',
    type: 'numeric',
    precision: 8,
    scale: 4,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  rate?: number;

  /** Monto de comisión resultante. */
  @Column({
    name: 'commission_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
  })
  @Field(() => Float)
  commissionAmount: number;

  /** Estado del asiento de comisión. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: CommissionStatus,
    enumName: 'commission_status',
    default: CommissionStatus.PENDING,
  })
  @Field(() => CommissionStatus)
  status: CommissionStatus;

  /** Fecha y hora en que se calculó la comisión. */
  @Column({
    name: 'calculated_at',
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  @Field(() => Date)
  calculatedAt: Date;

  /** Fecha y hora en que se pagó la comisión. */
  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  paidAt?: Date;

  /** Motivo de reversión de la comisión (si aplica). */
  @Column({ name: 'reversal_reason', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  reversalReason?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
