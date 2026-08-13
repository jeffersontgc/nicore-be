import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { Supplier } from './supplier.entity';

/**
 * Cuenta de crédito que la tienda mantiene con un proveedor:
 * límite de crédito otorgado y saldo actual adeudado.
 */
@Entity({ name: 'supplier_credit_accounts' })
@Index(['storeId', 'supplierId'], { unique: true })
@ObjectType()
export class SupplierCreditAccount {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la cuenta de crédito. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK interna a la tienda dueña de la cuenta. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la cuenta de crédito. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK interna al proveedor titular de la cuenta. */
  @Column({ name: 'supplier_id', type: 'bigint' })
  @HideField()
  supplierId: number;

  /** Proveedor titular de la cuenta de crédito. */
  @ManyToOne(() => Supplier, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'supplier_id' })
  @Field(() => Supplier)
  supplier: Relation<Supplier>;

  /** Límite de crédito otorgado por el proveedor. */
  @Column({
    name: 'credit_limit',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  creditLimit: number;

  /** Saldo actual adeudado al proveedor. */
  @Column({
    name: 'current_balance',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  currentBalance: number;

  /**
   * Estado de la cuenta. En el SQL es varchar(50) (no un tipo enum de
   * Postgres), por lo que se modela como string con default 'ACTIVE'.
   */
  @Column({ name: 'status', type: 'varchar', length: 50, default: 'ACTIVE' })
  @Field(() => String)
  status: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
