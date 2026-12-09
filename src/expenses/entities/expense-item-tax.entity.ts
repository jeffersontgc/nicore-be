import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Tax } from '../../products/entities/tax.entity';
import { TaxClassification } from '../../utils/enums';
import { ExpenseItem } from './expense-item.entity';

/**
 * Impuesto aplicado a una línea de gasto. Congela nombre, tasa y tipo del
 * impuesto al momento de registrar el gasto.
 */
@Entity({ name: 'expense_item_taxes' })
@Index(['expenseItemId'])
@ObjectType()
export class ExpenseItemTax {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK a la línea de gasto. */
  @Column({ name: 'expense_item_id', type: 'bigint' })
  @HideField()
  expenseItemId: number;

  /** Línea de gasto a la que aplica el impuesto. */
  @ManyToOne(() => ExpenseItem, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'expense_item_id' })
  @Field(() => ExpenseItem)
  expenseItem: Relation<ExpenseItem>;

  /** FK al impuesto de catálogo. */
  @Column({ name: 'tax_id', type: 'bigint' })
  @HideField()
  taxId: number;

  /** Impuesto de catálogo aplicado. */
  @ManyToOne(() => Tax, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tax_id' })
  @Field(() => Tax)
  tax: Relation<Tax>;

  /** Nombre del impuesto al momento del gasto. */
  @Column({ name: 'tax_name', type: 'varchar', length: 150 })
  @Field(() => String)
  taxName: string;

  /** Tasa del impuesto al momento del gasto. */
  @Column({ name: 'tax_rate', type: 'numeric', precision: 8, scale: 4 })
  @Field(() => Float)
  taxRate: number;

  /** Tipo del impuesto al momento del gasto. */
  @Column({
    name: 'tax_classification',
    type: 'enum',
    enum: TaxClassification,
    enumName: 'tax_classification',
  })
  @Field(() => TaxClassification)
  taxClassification: TaxClassification;

  /** Monto de impuesto calculado. */
  @Column({ name: 'tax_amount', type: 'numeric', precision: 18, scale: 2 })
  @Field(() => Float)
  taxAmount: number;
}
