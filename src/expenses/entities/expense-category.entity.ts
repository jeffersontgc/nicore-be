import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Account } from '../../accounting/entities/account.entity';
import { Store } from '../../stores/entities/store.entity';

/**
 * Categoría de gastos de una tienda. Permite clasificar los gastos y
 * mapearlos opcionalmente a una cuenta contable.
 */
@Entity({ name: 'expense_categories' })
@Index(['storeId', 'name'], { unique: true })
@Index(['storeId', 'code'], { unique: true })
@ObjectType()
export class ExpenseCategory {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la categoría de gasto. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda dueña de la categoría. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda dueña de la categoría de gasto. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Nombre de la categoría (único por tienda). */
  @Column({ name: 'name', type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  /** Código interno de la categoría (único por tienda). */
  @Column({ name: 'code', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  code?: string;

  /** Descripción de la categoría. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** FK a la cuenta contable asociada. */
  @Column({ name: 'accounting_account_id', type: 'bigint', nullable: true })
  @HideField()
  accountingAccountId?: number;

  /** Cuenta contable asociada a la categoría. */
  @ManyToOne(() => Account, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'accounting_account_id' })
  @Field(() => Account, { nullable: true })
  accountingAccount?: Relation<Account>;

  /** Indica si la categoría está activa. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;
}
