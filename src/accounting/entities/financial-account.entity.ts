import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { FinancialAccountType } from '../../utils/enums';
import { Account } from './account.entity';

/**
 * Cuenta financiera de una tienda (tabla `financial_accounts`).
 * Representa bancos, cajas u otras cuentas de efectivo, opcionalmente
 * ligadas a una sucursal y a una cuenta del catálogo contable.
 */
@Entity({ name: 'financial_accounts' })
@ObjectType()
export class FinancialAccount {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la cuenta financiera. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda dueña de la cuenta financiera. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la cuenta financiera. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal asociada. */
  @Column({ name: 'store_branch_id', type: 'bigint', nullable: true })
  @HideField()
  storeBranchId?: number;

  /** Sucursal asociada a la cuenta financiera. */
  @ManyToOne(() => StoreBranch, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch, { nullable: true })
  storeBranch?: Relation<StoreBranch>;

  /** Nombre de la cuenta financiera. */
  @Column({ name: 'name', type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  /** Tipo de cuenta financiera (banco, caja, otro). */
  @Column({
    name: 'type',
    type: 'enum',
    enum: FinancialAccountType,
    enumName: 'financial_account_type',
  })
  @Field(() => FinancialAccountType)
  type: FinancialAccountType;

  /** Código de moneda ISO 4217. */
  @Column({ name: 'currency_code', type: 'varchar', length: 3 })
  @Field(() => String)
  currencyCode: string;

  /** Número de cuenta bancaria. */
  @Column({
    name: 'account_number',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  accountNumber?: string;

  /** Nombre del banco. */
  @Column({ name: 'bank_name', type: 'varchar', length: 150, nullable: true })
  @Field(() => String, { nullable: true })
  bankName?: string;

  /** FK a la cuenta del catálogo contable vinculada. */
  @Column({ name: 'accounting_account_id', type: 'bigint', nullable: true })
  @HideField()
  accountingAccountId?: number;

  /** Cuenta del catálogo contable vinculada. */
  @ManyToOne(() => Account, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'accounting_account_id' })
  @Field(() => Account, { nullable: true })
  accountingAccount?: Relation<Account>;

  /** Saldo de apertura. */
  @Column({
    name: 'opening_balance',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  openingBalance: number;

  /** Saldo actual. */
  @Column({
    name: 'current_balance',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  currentBalance: number;

  /** Indica si la cuenta financiera está activa. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;
}
