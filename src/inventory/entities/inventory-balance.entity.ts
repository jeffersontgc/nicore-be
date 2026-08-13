import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';

/**
 * Saldo (existencias) de una variante de producto por sucursal.
 * Es el consolidado de cantidades, costos y parámetros de reabastecimiento.
 */
@Entity({ name: 'inventory_balances' })
@Index(['storeBranchId', 'productVariantId'], { unique: true })
@ObjectType()
export class InventoryBalance {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del saldo de inventario. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria del saldo. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal del saldo. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal a la que corresponde el saldo. */
  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** FK a la variante de producto. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto del saldo. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Cantidad total en existencia. */
  @Column({
    name: 'quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 0,
  })
  @Field(() => Float)
  quantity: number;

  /** Cantidad reservada. */
  @Column({
    name: 'reserved_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 0,
  })
  @Field(() => Float)
  reservedQuantity: number;

  /** Cantidad disponible (existencia menos reservas). */
  @Column({
    name: 'available_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 0,
  })
  @Field(() => Float)
  availableQuantity: number;

  /** Costo promedio ponderado. */
  @Column({
    name: 'average_cost',
    type: 'numeric',
    precision: 15,
    scale: 4,
    default: 0,
  })
  @Field(() => Float)
  averageCost: number;

  /** Último costo de compra registrado. */
  @Column({
    name: 'last_cost',
    type: 'numeric',
    precision: 15,
    scale: 4,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  lastCost?: number;

  /** Existencia mínima permitida. */
  @Column({
    name: 'minimum_stock',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 0,
  })
  @Field(() => Float)
  minimumStock: number;

  /** Existencia máxima permitida. */
  @Column({
    name: 'maximum_stock',
    type: 'numeric',
    precision: 15,
    scale: 3,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  maximumStock?: number;

  /** Punto de reorden. */
  @Column({
    name: 'reorder_point',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 0,
  })
  @Field(() => Float)
  reorderPoint: number;

  /** Cantidad sugerida de reorden. */
  @Column({
    name: 'reorder_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  reorderQuantity?: number;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
