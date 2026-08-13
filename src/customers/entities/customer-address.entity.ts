import { Field, HideField, ObjectType } from '@nestjs/graphql';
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
import { Customer } from './customer.entity';

/**
 * Dirección de un cliente (tabla `customer_addresses`).
 * Un cliente puede registrar múltiples direcciones y marcar una por defecto.
 */
@Entity({ name: 'customer_addresses' })
@ObjectType()
export class CustomerAddress {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la dirección. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'customer_id', type: 'bigint' })
  @HideField()
  customerId: number;

  /** Cliente dueño de la dirección. */
  @ManyToOne(() => Customer, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'customer_id' })
  @Field(() => Customer)
  customer: Relation<Customer>;

  /** Etiqueta de la dirección (casa, oficina…). */
  @Column({ name: 'label', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  label?: string;

  /** Dirección completa. */
  @Column({ name: 'address', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  address?: string;

  @Column({ name: 'city', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  city?: string;

  @Column({ name: 'state', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  state?: string;

  @Column({ name: 'country', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  country?: string;

  @Column({
    name: 'postal_code',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  postalCode?: string;

  /** Indica si es la dirección por defecto del cliente. */
  @Column({ name: 'is_default', type: 'boolean', default: false })
  @Field(() => Boolean)
  isDefault: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
