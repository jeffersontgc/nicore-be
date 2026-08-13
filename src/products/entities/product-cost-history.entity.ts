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
import { Store } from '../../stores/entities/store.entity';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { User } from '../../users/entities/user.entity';
import { ProductVariant } from './product-variant.entity';

/**
 * Historial de cambios de costo de una variante de producto
 * (compras, ajustes manuales, etc.).
 */
@Entity({ name: 'product_cost_history' })
@ObjectType()
export class ProductCostHistory {
  /** Identificador numérico interno (nunca expuesto en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del registro. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el registro. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto cuyo costo cambió. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  @Column({ name: 'supplier_id', type: 'bigint', nullable: true })
  @HideField()
  supplierId?: number;

  /** Proveedor asociado al cambio de costo. */
  @ManyToOne(() => Supplier, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'supplier_id' })
  @Field(() => Supplier, { nullable: true })
  supplier?: Relation<Supplier>;

  /** Costo anterior. */
  @Column({
    name: 'old_cost',
    type: 'numeric',
    precision: 15,
    scale: 4,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  oldCost?: number;

  /** Costo nuevo. */
  @Column({ name: 'new_cost', type: 'numeric', precision: 15, scale: 4 })
  @Field(() => Float)
  newCost: number;

  /** Código de moneda ISO 4217. */
  @Column({ name: 'currency_code', type: 'varchar', length: 3 })
  @Field(() => String)
  currencyCode: string;

  /** Fecha desde la que el nuevo costo es efectivo. */
  @Column({ name: 'effective_from', type: 'timestamptz' })
  @Field(() => Date)
  effectiveFrom: Date;

  /** Tipo de origen del cambio (ej. PURCHASE, MANUAL). */
  @Column({ name: 'source_type', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  sourceType?: string;

  /** Identificador del origen del cambio. */
  @Column({ name: 'source_id', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  sourceId?: string;

  /** Motivo del cambio. */
  @Column({ name: 'reason', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reason?: string;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  /** Usuario que registró el cambio. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User, { nullable: true })
  createdByUser?: Relation<User>;

  /** Fecha de creación. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
