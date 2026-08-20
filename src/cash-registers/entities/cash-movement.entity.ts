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
import { CashMovementType } from '../../utils/enums';
import { User } from '../../users/entities/user.entity';
import { SalePayment } from '../../sales/entities/sale-payment.entity';
import { SaleReturnPayment } from '../../sales/entities/sale-return-payment.entity';
import { CustomerCreditTransaction } from '../../customers/entities/customer-credit-transaction.entity';
import { ExpensePayment } from '../../expenses/entities/expense-payment.entity';
import { CashRegisterSession } from './cash-register-session.entity';

/**
 * Movimiento de caja (tabla `cash_movements`).
 * Registra entradas y salidas de dinero dentro de una sesión de caja:
 * ventas, devoluciones, depósitos, retiros, ajustes, apertura y cierre.
 */
@Entity({ name: 'cash_movements' })
@ObjectType()
export class CashMovement {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del movimiento. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'cash_session_id', type: 'bigint' })
  @HideField()
  cashSessionId: number;

  /** Sesión de caja a la que pertenece el movimiento. */
  @ManyToOne(() => CashRegisterSession, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'cash_session_id' })
  @Field(() => CashRegisterSession)
  cashSession: Relation<CashRegisterSession>;

  /** Tipo de movimiento de caja. */
  @Column({
    name: 'movement_type',
    type: 'enum',
    enum: CashMovementType,
    enumName: 'cash_movement_type',
  })
  @Field(() => CashMovementType)
  movementType: CashMovementType;

  /** Monto del movimiento. */
  @Column({ name: 'amount', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  amount: number;

  @Column({ name: 'sale_payment_id', type: 'bigint', nullable: true })
  @HideField()
  salePaymentId?: number;

  /** Pago de venta asociado (si aplica). */
  @ManyToOne(() => SalePayment, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sale_payment_id' })
  @Field(() => SalePayment, { nullable: true })
  salePayment?: Relation<SalePayment>;

  @Column({ name: 'sale_return_payment_id', type: 'bigint', nullable: true })
  @HideField()
  saleReturnPaymentId?: number;

  /** Pago de devolución de venta asociado (si aplica). */
  @ManyToOne(() => SaleReturnPayment, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sale_return_payment_id' })
  @Field(() => SaleReturnPayment, { nullable: true })
  saleReturnPayment?: Relation<SaleReturnPayment>;

  @Column({ name: 'credit_transaction_id', type: 'bigint', nullable: true })
  @HideField()
  creditTransactionId?: number;

  /**
   * Abono a un fiado que originó este movimiento.
   *
   * El abono entra a la caja pero no es una venta ni una devolución, así que
   * no encaja en los otros dos enlaces. Sin él, el dinero entraría sin saberse
   * de qué deuda venía.
   */
  @ManyToOne(() => CustomerCreditTransaction, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'credit_transaction_id' })
  @Field(() => CustomerCreditTransaction, { nullable: true })
  creditTransaction?: Relation<CustomerCreditTransaction>;

  @Column({ name: 'expense_payment_id', type: 'bigint', nullable: true })
  @HideField()
  expensePaymentId?: number;

  /**
   * Pago de gasto que originó este movimiento.
   *
   * Pagar un gasto en efectivo saca plata de la gaveta, y sin este enlace ese
   * retiro era indistinguible de uno que alguien hiciera a mano. La
   * contabilidad lo habría contabilizado dos veces —una por el pago del gasto y
   * otra por el retiro— y el gasto saldría al doble en el estado de resultados.
   */
  @ManyToOne(() => ExpensePayment, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'expense_payment_id' })
  @Field(() => ExpensePayment, { nullable: true })
  expensePayment?: Relation<ExpensePayment>;

  /** Referencia externa del movimiento. */
  @Column({ name: 'reference', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reference?: string;

  /** Descripción del movimiento. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  /** Usuario que registró el movimiento. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User, { nullable: true })
  createdByUser?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
