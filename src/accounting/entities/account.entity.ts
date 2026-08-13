import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import {
  AccountingAccountType,
  AccountingNormalBalance,
} from '../../utils/enums';

/**
 * Cuenta del catálogo contable de una tienda (tabla `accounts`).
 * Estructura jerárquica mediante auto-referencia `parent_id`.
 */
@Entity({ name: 'accounts' })
@Index(['storeId', 'code'], { unique: true })
@ObjectType()
export class Account {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la cuenta contable. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda dueña de la cuenta. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la cuenta contable. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la cuenta padre (jerarquía del catálogo). */
  @Column({ name: 'parent_id', type: 'bigint', nullable: true })
  @HideField()
  parentId?: number;

  /** Cuenta padre en la jerarquía del catálogo. */
  @ManyToOne(() => Account, (account) => account.children, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'parent_id' })
  @Field(() => Account, { nullable: true })
  parent?: Relation<Account>;

  /** Cuentas hijas (navegación interna, no expuesta en GraphQL). */
  @OneToMany(() => Account, (account) => account.parent)
  @HideField()
  children?: Relation<Account>[];

  /** Código de la cuenta (único por tienda). */
  @Column({ name: 'code', type: 'varchar', length: 50 })
  @Field(() => String)
  code: string;

  /** Nombre de la cuenta contable. */
  @Column({ name: 'name', type: 'varchar', length: 255 })
  @Field(() => String)
  name: string;

  /** Tipo de cuenta (activo, pasivo, patrimonio, ingreso, gasto). */
  @Column({
    name: 'account_type',
    type: 'enum',
    enum: AccountingAccountType,
    enumName: 'accounting_account_type',
  })
  @Field(() => AccountingAccountType)
  accountType: AccountingAccountType;

  /** Naturaleza del saldo de la cuenta (deudora o acreedora). */
  @Column({
    name: 'normal_balance',
    type: 'enum',
    enum: AccountingNormalBalance,
    enumName: 'accounting_normal_balance',
  })
  @Field(() => AccountingNormalBalance)
  normalBalance: AccountingNormalBalance;

  /** Descripción de la cuenta. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Indica si la cuenta fue creada por el sistema. */
  @Column({ name: 'is_system', type: 'boolean', default: false })
  @Field(() => Boolean)
  isSystem: boolean;

  /** Indica si es una cuenta de control (no recibe movimientos directos). */
  @Column({ name: 'is_control_account', type: 'boolean', default: false })
  @Field(() => Boolean)
  isControlAccount: boolean;

  /** Indica si la cuenta admite asientos manuales. */
  @Column({ name: 'allow_manual_entries', type: 'boolean', default: true })
  @Field(() => Boolean)
  allowManualEntries: boolean;

  /** Indica si la cuenta está activa. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
