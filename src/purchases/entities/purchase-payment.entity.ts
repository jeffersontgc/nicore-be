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
import { PurchasePaymentStatus } from '../../utils/enums';
import { Purchase } from './purchase.entity';

/**
 * Pago aplicado a una compra. Registra el método de pago, la cuenta financiera
 * o la sesión de caja desde la que se realizó el desembolso al proveedor.
 */
@Entity({ name: 'purchase_payments' })
@ObjectType()
export class PurchasePayment {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del pago. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la compra pagada. */
  @Column({ name: 'purchase_id', type: 'bigint' })
  @HideField()
  purchaseId: number;

  /** Compra a la que se aplica el pago. */
  @ManyToOne(() => Purchase, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'purchase_id' })
  @Field(() => Purchase)
  purchase: Relation<Purchase>;

  /** FK al método de pago utilizado. */
  @Column({ name: 'payment_method_id', type: 'bigint', nullable: true })
  @HideField()
  paymentMethodId?: number;

  /** Método de pago utilizado. */
  @ManyToOne(() => PaymentMethod, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'payment_method_id' })
  @Field(() => PaymentMethod, { nullable: true })
  paymentMethod?: Relation<PaymentMethod>;

  /** FK a la cuenta financiera usada (sin FK declarada en el SQL). */
  @Column({ name: 'financial_account_id', type: 'bigint', nullable: true })
  @HideField()
  financialAccountId?: number;

  /** Cuenta financiera desde la que se pagó. */
  @ManyToOne(() => FinancialAccount, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'financial_account_id' })
  @Field(() => FinancialAccount, { nullable: true })
  financialAccount?: Relation<FinancialAccount>;

  /** FK a la sesión de caja usada (sin FK declarada en el SQL). */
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
  @Column({ name: 'amount', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  amount: number;

  /** Código de moneda ISO 4217 del pago. */
  @Column({ name: 'currency_code', type: 'varchar', length: 3 })
  @Field(() => String)
  currencyCode: string;

  /** Referencia externa del pago (transferencia, cheque, voucher…). */
  @Column({ name: 'reference', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reference?: string;

  /** Estado del pago. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: PurchasePaymentStatus,
    enumName: 'purchase_payment_status',
    default: PurchasePaymentStatus.COMPLETED,
  })
  @Field(() => PurchasePaymentStatus)
  status: PurchasePaymentStatus;

  /** Fecha y hora en que se efectuó el pago. */
  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  paidAt?: Date;

  /** FK al usuario que registró el pago (sin FK declarada en el SQL). */
  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  /** Usuario que registró el pago. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User, { nullable: true })
  createdByUser?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
