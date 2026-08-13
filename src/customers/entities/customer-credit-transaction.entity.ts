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
import { CreditTransactionType } from '../../utils/enums';
import { User } from '../../users/entities/user.entity';
import { Sale } from '../../sales/entities/sale.entity';
import { SaleReturn } from '../../sales/entities/sale-return.entity';
import { CustomerCreditAccount } from './customer-credit-account.entity';

/**
 * Transacción de crédito de un cliente (tabla `customer_credit_transactions`).
 * Registra cargos, pagos, ajustes, devoluciones y reversos sobre la cuenta
 * de crédito, junto con el saldo resultante.
 */
@Entity({ name: 'customer_credit_transactions' })
@ObjectType()
export class CustomerCreditTransaction {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la transacción. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'credit_account_id', type: 'bigint' })
  @HideField()
  creditAccountId: number;

  /** Cuenta de crédito afectada. */
  @ManyToOne(() => CustomerCreditAccount, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'credit_account_id' })
  @Field(() => CustomerCreditAccount)
  creditAccount: Relation<CustomerCreditAccount>;

  @Column({ name: 'sale_id', type: 'bigint', nullable: true })
  @HideField()
  saleId?: number;

  /** Venta asociada a la transacción (si aplica). */
  @ManyToOne(() => Sale, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sale_id' })
  @Field(() => Sale, { nullable: true })
  sale?: Relation<Sale>;

  @Column({ name: 'sale_return_id', type: 'bigint', nullable: true })
  @HideField()
  saleReturnId?: number;

  /** Devolución de venta asociada (si aplica). */
  @ManyToOne(() => SaleReturn, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sale_return_id' })
  @Field(() => SaleReturn, { nullable: true })
  saleReturn?: Relation<SaleReturn>;

  /** Tipo de transacción de crédito. */
  @Column({
    name: 'transaction_type',
    type: 'enum',
    enum: CreditTransactionType,
    enumName: 'credit_transaction_type',
  })
  @Field(() => CreditTransactionType)
  transactionType: CreditTransactionType;

  /** Monto de la transacción. */
  @Column({ name: 'amount', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  amount: number;

  /** Saldo de la cuenta después de la transacción. */
  @Column({ name: 'balance_after', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  balanceAfter: number;

  /** Referencia externa de la transacción. */
  @Column({ name: 'reference', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reference?: string;

  /** Notas de la transacción. */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  /** Usuario que registró la transacción. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User, { nullable: true })
  createdByUser?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
