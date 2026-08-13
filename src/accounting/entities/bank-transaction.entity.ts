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
import { User } from '../../users/entities/user.entity';
import { BankTransactionType } from '../../utils/enums';
import { FinancialAccount } from './financial-account.entity';
import { JournalEntry } from './journal-entry.entity';

/**
 * Transacción bancaria (tabla `bank_transactions`).
 * Movimiento sobre una cuenta financiera, opcionalmente vinculado
 * a un asiento contable y sujeto a conciliación.
 */
@Entity({ name: 'bank_transactions' })
@ObjectType()
export class BankTransaction {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la transacción bancaria. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la cuenta financiera de la transacción. */
  @Column({ name: 'financial_account_id', type: 'bigint' })
  @HideField()
  financialAccountId: number;

  /** Cuenta financiera sobre la que se registra la transacción. */
  @ManyToOne(() => FinancialAccount, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'financial_account_id' })
  @Field(() => FinancialAccount)
  financialAccount: Relation<FinancialAccount>;

  /** Fecha de la transacción. */
  @Column({ name: 'transaction_date', type: 'date' })
  @Field(() => String)
  transactionDate: string;

  /** Tipo de transacción bancaria. */
  @Column({
    name: 'type',
    type: 'enum',
    enum: BankTransactionType,
    enumName: 'bank_transaction_type',
  })
  @Field(() => BankTransactionType)
  type: BankTransactionType;

  /** Monto de la transacción. */
  @Column({ name: 'amount', type: 'numeric', precision: 18, scale: 2 })
  @Field(() => Float)
  amount: number;

  /** Referencia externa de la transacción. */
  @Column({ name: 'reference', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reference?: string;

  /** Descripción de la transacción. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** FK al asiento contable vinculado. */
  @Column({ name: 'journal_entry_id', type: 'bigint', nullable: true })
  @HideField()
  journalEntryId?: number;

  /** Asiento contable vinculado a la transacción. */
  @ManyToOne(() => JournalEntry, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'journal_entry_id' })
  @Field(() => JournalEntry, { nullable: true })
  journalEntry?: Relation<JournalEntry>;

  /** Indica si la transacción ya fue conciliada. */
  @Column({ name: 'reconciled', type: 'boolean', default: false })
  @Field(() => Boolean)
  reconciled: boolean;

  /** Fecha y hora de conciliación. */
  @Column({ name: 'reconciled_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  reconciledAt?: Date;

  /** FK al usuario que registró la transacción. */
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
