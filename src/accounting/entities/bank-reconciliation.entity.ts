import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { BankReconciliationStatus } from '../../utils/enums';
import { FinancialAccount } from './financial-account.entity';

/**
 * Conciliación bancaria (tabla `bank_reconciliations`).
 * Compara el estado de cuenta bancario contra el saldo del sistema
 * para un rango de fechas de una cuenta financiera.
 */
@Entity({ name: 'bank_reconciliations' })
@ObjectType()
export class BankReconciliation {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la conciliación bancaria. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la cuenta financiera conciliada. */
  @Column({ name: 'financial_account_id', type: 'bigint' })
  @HideField()
  financialAccountId: number;

  /** Cuenta financiera objeto de la conciliación. */
  @ManyToOne(() => FinancialAccount, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'financial_account_id' })
  @Field(() => FinancialAccount)
  financialAccount: Relation<FinancialAccount>;

  /** Fecha inicial del estado de cuenta. */
  @Column({ name: 'statement_start_date', type: 'date' })
  @Field(() => String)
  statementStartDate: string;

  /** Fecha final del estado de cuenta. */
  @Column({ name: 'statement_end_date', type: 'date' })
  @Field(() => String)
  statementEndDate: string;

  /** Saldo inicial según el estado de cuenta. */
  @Column({ name: 'opening_balance', type: 'numeric', precision: 18, scale: 2 })
  @Field(() => Float)
  openingBalance: number;

  /** Saldo final según el estado de cuenta. */
  @Column({ name: 'closing_balance', type: 'numeric', precision: 18, scale: 2 })
  @Field(() => Float)
  closingBalance: number;

  /** Saldo calculado por el sistema. */
  @Column({ name: 'system_balance', type: 'numeric', precision: 18, scale: 2 })
  @Field(() => Float)
  systemBalance: number;

  /** Diferencia entre el estado de cuenta y el sistema. */
  @Column({
    name: 'difference_amount',
    type: 'numeric',
    precision: 18,
    scale: 2,
  })
  @Field(() => Float)
  differenceAmount: number;

  /** Estado de la conciliación bancaria. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: BankReconciliationStatus,
    enumName: 'bank_reconciliation_status',
    default: BankReconciliationStatus.DRAFT,
  })
  @Field(() => BankReconciliationStatus)
  status: BankReconciliationStatus;

  /** FK al usuario que creó la conciliación. */
  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que creó la conciliación. */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  createdByUser: Relation<User>;

  /** FK al usuario que completó la conciliación. */
  @Column({ name: 'completed_by', type: 'bigint', nullable: true })
  @HideField()
  completedBy?: number;

  /** Usuario que completó la conciliación. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'completed_by' })
  @Field(() => User, { nullable: true })
  completedByUser?: Relation<User>;

  /** Fecha y hora en que se completó la conciliación. */
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  completedAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
