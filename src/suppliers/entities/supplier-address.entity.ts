import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Supplier } from './supplier.entity';

/**
 * Dirección asociada a un proveedor, con banderas para indicar
 * si es dirección de facturación y/o de envío.
 */
@Entity({ name: 'supplier_addresses' })
@ObjectType()
export class SupplierAddress {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la dirección. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK interna al proveedor dueño de la dirección. */
  @Column({ name: 'supplier_id', type: 'bigint' })
  @HideField()
  supplierId: number;

  /** Proveedor al que pertenece la dirección. */
  @ManyToOne(() => Supplier, (supplier) => supplier.addresses, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'supplier_id' })
  @Field(() => Supplier)
  supplier: Relation<Supplier>;

  /** Etiqueta descriptiva de la dirección (ej. Bodega central). */
  @Column({ name: 'label', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  label?: string;

  /** Dirección completa (calle, número, referencias). */
  @Column({ name: 'address', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  address?: string;

  /** Ciudad. */
  @Column({ name: 'city', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  city?: string;

  /** Estado / provincia / departamento. */
  @Column({ name: 'state', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  state?: string;

  /** País. */
  @Column({ name: 'country', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  country?: string;

  /** Código postal. */
  @Column({
    name: 'postal_code',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  postalCode?: string;

  /** Indica si es la dirección de facturación. */
  @Column({ name: 'is_billing', type: 'boolean', default: false })
  @Field(() => Boolean)
  isBilling: boolean;

  /** Indica si es la dirección de envío. */
  @Column({ name: 'is_shipping', type: 'boolean', default: false })
  @Field(() => Boolean)
  isShipping: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
