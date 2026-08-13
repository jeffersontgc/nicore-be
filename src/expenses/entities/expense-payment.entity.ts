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
import { FinancialAccount } from '../../accounting/entities/financial-account.entity';
import { CashRegisterSession } from '../../cash-registers/entities/cash-register-session.entity';
import { PaymentMethod } from '../../sales/entities/payment-method.entity';
import { User } from '../../users/entities/user.entity';
import { ExpensePaymentStatus } from '../../utils/enums';
import { Expense } from './expense.entity';

/**
 * Pago aplicado a un gasto. Registra el método de pago, la cuenta financiera
 * o la sesión de caja desde la que se realizó el desembolso.
 */
@Entity({ name: 'expense_payments' })
@ObjectType()
export class ExpensePayment {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del pago. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK al gasto pagado. */
  @Column({ name: 'expense_id', type: 'bigint' })
  @HideField()
  expenseId: number;

  /** Gasto al que se aplica el pago. */
  @ManyToOne(() => Expense, (expense) => expense.payments, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'expense_id' })
  @Field(() => Expense)
  expense: Relation<Expense>;

  /** FK al método de pago utilizado. */
  @Column({ name: 'payment_method_id', type: 'bigint', nullable: true })
  @HideField()
  paymentMethodId?: number;

  /** Método de pago utilizado. */
  @ManyToOne(() => PaymentMethod, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'payment_method_id' })
  @Field(() => PaymentMethod, { nullable: true })
  paymentMethod?: Relation<PaymentMethod>;

  /** FK a la cuenta financiera de origen. */
  @Column({ name: 'financial_account_id', type: 'bigint', nullable: true })
  @HideField()
  financialAccountId?: number;

  /** Cuenta financiera desde la que se pagó. */
  @ManyToOne(() => FinancialAccount, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'financial_account_id' })
  @Field(() => FinancialAccount, { nullable: true })
  financialAccount?: Relation<FinancialAccount>;

  /** FK a la sesión de caja desde la que se pagó. */
  @Column({ name: 'cash_session_id', type: 'bigint', nullable: true })
  @HideField()
  cashSessionId?: number;

  /** Sesión de caja desde la que se pagó. */
  @ManyToOne(() => CashRegisterSession, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'cash_session_id' })
  @Field(() => CashRegisterSession, { nullable: true })
  cashSession?: Relation<CashRegisterSession>;

  /** Monto pagado. */
  @Column({ name: 'amount', type: 'numeric', precision: 18, scale: 2 })
  @Field(() => Float)
  amount: number;

  /** Código de moneda ISO 4217 del pago. */
  @Column({ name: 'currency_code', type: 'varchar', length: 3 })
  @Field(() => String)
  currencyCode: string;

  /** Referencia externa del pago (número de cheque, transferencia, etc.). */
  @Column({ name: 'reference', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reference?: string;

  /** Estado del pago. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: ExpensePaymentStatus,
    enumName: 'expense_payment_status',
    default: ExpensePaymentStatus.COMPLETED,
  })
  @Field(() => ExpensePaymentStatus)
  status: ExpensePaymentStatus;

  /** Fecha y hora en que se realizó el pago. */
  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  paidAt?: Date;

  /** FK al usuario que registró el pago. */
  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  /** Usuario que registró el pago. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User, { nullable: true })
  creator?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
