import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Account } from '../../accounting/entities/account.entity';
import { ExpenseCategory } from './expense-category.entity';
import { Expense } from './expense.entity';

/**
 * Línea de detalle de un gasto. Clasifica un monto en una categoría de gasto
 * y opcionalmente en una cuenta contable específica.
 */
@Entity({ name: 'expense_items' })
@ObjectType()
export class ExpenseItem {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK al gasto al que pertenece la línea. */
  @Column({ name: 'expense_id', type: 'bigint' })
  @HideField()
  expenseId: number;

  /** Gasto al que pertenece la línea. */
  @ManyToOne(() => Expense, (expense) => expense.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'expense_id' })
  @Field(() => Expense)
  expense: Relation<Expense>;

  /** FK a la categoría de gasto de la línea. */
  @Column({ name: 'expense_category_id', type: 'bigint' })
  @HideField()
  expenseCategoryId: number;

  /** Categoría de gasto de la línea. */
  @ManyToOne(() => ExpenseCategory, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'expense_category_id' })
  @Field(() => ExpenseCategory)
  expenseCategory: Relation<ExpenseCategory>;

  /** Descripción de la línea. */
  @Column({ name: 'description', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Cantidad. */
  @Column({
    name: 'quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 1,
  })
  @Field(() => Float)
  quantity: number;

  /** Monto unitario. */
  @Column({ name: 'unit_amount', type: 'numeric', precision: 18, scale: 2 })
  @Field(() => Float)
  unitAmount: number;

  /** Monto de impuestos de la línea. */
  @Column({
    name: 'tax_amount',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  taxAmount: number;

  /** Subtotal de la línea (sin impuestos). */
  @Column({ name: 'subtotal', type: 'numeric', precision: 18, scale: 2 })
  @Field(() => Float)
  subtotal: number;

  /** Total de la línea (subtotal + impuestos). */
  @Column({ name: 'total', type: 'numeric', precision: 18, scale: 2 })
  @Field(() => Float)
  total: number;

  /** FK a la cuenta contable específica de la línea. */
  @Column({ name: 'accounting_account_id', type: 'bigint', nullable: true })
  @HideField()
  accountingAccountId?: number;

  /** Cuenta contable específica de la línea. */
  @ManyToOne(() => Account, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'accounting_account_id' })
  @Field(() => Account, { nullable: true })
  accountingAccount?: Relation<Account>;
}
