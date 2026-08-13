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
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';

/**
 * Lote de inventario (batch) de una variante de producto en una sucursal.
 * Permite el seguimiento por número de lote y fecha de expiración.
 */
@Entity({ name: 'inventory_lots' })
@Index(['storeBranchId', 'productVariantId', 'batchNumber'], { unique: true })
@ObjectType()
export class InventoryLot {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del lote. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria del lote. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal donde reside el lote. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde reside el lote. */
  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** FK a la variante de producto. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto a la que pertenece el lote. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Número de lote (batch). */
  @Column({ name: 'batch_number', type: 'varchar', length: 100 })
  @Field(() => String)
  batchNumber: string;

  /** Fecha de expiración del lote (YYYY-MM-DD). */
  @Column({ name: 'expiration_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  expirationDate?: string;

  /** Cantidad total del lote. */
  @Column({
    name: 'quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 0,
  })
  @Field(() => Float)
  quantity: number;

  /** Cantidad reservada del lote. */
  @Column({
    name: 'reserved_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 0,
  })
  @Field(() => Float)
  reservedQuantity: number;

  /** Costo unitario del lote. */
  @Column({
    name: 'unit_cost',
    type: 'numeric',
    precision: 15,
    scale: 4,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  unitCost?: number;

  /** Indica si el lote está activo. */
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
