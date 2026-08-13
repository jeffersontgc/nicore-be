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
import { Customer } from './customer.entity';

/**
 * Cuenta de crédito de un cliente (tabla `customer_credit_accounts`).
 * Controla el límite de crédito y el saldo actual; única por tienda y cliente.
 */
@Entity({ name: 'customer_credit_accounts' })
@Index(['storeId', 'customerId'], { unique: true })
@ObjectType()
export class CustomerCreditAccount {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la cuenta de crédito. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la cuenta. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'customer_id', type: 'bigint' })
  @HideField()
  customerId: number;

  /** Cliente titular de la cuenta de crédito. */
  @ManyToOne(() => Customer, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'customer_id' })
  @Field(() => Customer)
  customer: Relation<Customer>;

  /** Límite de crédito otorgado. */
  @Column({
    name: 'credit_limit',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  creditLimit: number;

  /** Saldo actual de la cuenta. */
  @Column({
    name: 'current_balance',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  currentBalance: number;

  /** Estado de la cuenta (varchar libre en la base de datos). */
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
