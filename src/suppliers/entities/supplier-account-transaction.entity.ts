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
import { SupplierTransactionType } from '../../utils/enums';
import { Purchase } from '../../purchases/entities/purchase.entity';
import { PurchasePayment } from '../../purchases/entities/purchase-payment.entity';
import { PurchaseReturn } from '../../purchases/entities/purchase-return.entity';
import { User } from '../../users/entities/user.entity';
import { SupplierCreditAccount } from './supplier-credit-account.entity';

/**
 * Movimiento (cargo, pago, devolución, ajuste o reversión) sobre la
 * cuenta de crédito de un proveedor, con el saldo resultante.
 */
@Entity({ name: 'supplier_account_transactions' })
@ObjectType()
export class SupplierAccountTransaction {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la transacción. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK interna a la cuenta de crédito del proveedor. */
  @Column({ name: 'supplier_account_id', type: 'bigint' })
  @HideField()
  supplierAccountId: number;

  /** Cuenta de crédito del proveedor sobre la que aplica el movimiento. */
  @ManyToOne(() => SupplierCreditAccount, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'supplier_account_id' })
  @Field(() => SupplierCreditAccount)
  supplierAccount: Relation<SupplierCreditAccount>;

  /** FK interna a la compra que originó el movimiento. */
  @Column({ name: 'purchase_id', type: 'bigint', nullable: true })
  @HideField()
  purchaseId?: number;

  /** Compra que originó el movimiento. */
  @ManyToOne(() => Purchase, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'purchase_id' })
  @Field(() => Purchase, { nullable: true })
  purchase?: Relation<Purchase>;

  /** FK interna al pago de compra que originó el movimiento. */
  @Column({ name: 'purchase_payment_id', type: 'bigint', nullable: true })
  @HideField()
  purchasePaymentId?: number;

  /** Pago de compra que originó el movimiento. */
  @ManyToOne(() => PurchasePayment, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'purchase_payment_id' })
  @Field(() => PurchasePayment, { nullable: true })
  purchasePayment?: Relation<PurchasePayment>;

  /** FK interna a la devolución de compra que originó el movimiento. */
  @Column({ name: 'purchase_return_id', type: 'bigint', nullable: true })
  @HideField()
  purchaseReturnId?: number;

  /** Devolución de compra que originó el movimiento. */
  @ManyToOne(() => PurchaseReturn, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'purchase_return_id' })
  @Field(() => PurchaseReturn, { nullable: true })
  purchaseReturn?: Relation<PurchaseReturn>;

  /** FK interna a la retención IR que originó el movimiento. */
  @Column({ name: 'ir_withholding_id', type: 'bigint', nullable: true })
  @HideField()
  irWithholdingId?: number;

  /** Tipo de transacción sobre la cuenta del proveedor. */
  @Column({
    name: 'transaction_type',
    type: 'enum',
    enum: SupplierTransactionType,
    enumName: 'supplier_transaction_type',
  })
  @Field(() => SupplierTransactionType)
  transactionType: SupplierTransactionType;

  /** Monto del movimiento. */
  @Column({ name: 'amount', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  amount: number;

  /** Saldo de la cuenta después de aplicar el movimiento. */
  @Column({ name: 'balance_after', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  balanceAfter: number;

  /** Referencia externa del movimiento (nº de documento, etc.). */
  @Column({ name: 'reference', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reference?: string;

  /** Notas del movimiento. */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  /** FK interna (columna created_by) al usuario que registró el movimiento. */
  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  /** Usuario que registró el movimiento. */
  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User, { nullable: true })
  creator?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
