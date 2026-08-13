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
import { InventoryLot } from './inventory-lot.entity';

/**
 * Número de serie de una unidad individual de producto en inventario.
 * Permite el seguimiento por serial (serialized inventory).
 */
@Entity({ name: 'inventory_serials' })
@Index(['storeBranchId', 'serialNumber'], { unique: true })
@ObjectType()
export class InventorySerial {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del serial. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria del serial. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal donde reside la unidad. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde reside la unidad. */
  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** FK a la variante de producto. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto a la que pertenece la unidad. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Número de serie de la unidad. */
  @Column({ name: 'serial_number', type: 'varchar', length: 150 })
  @Field(() => String)
  serialNumber: string;

  /** FK al lote de inventario asociado. */
  @Column({ name: 'inventory_lot_id', type: 'bigint', nullable: true })
  @HideField()
  inventoryLotId?: number;

  /** Lote de inventario al que pertenece la unidad. */
  @ManyToOne(() => InventoryLot, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'inventory_lot_id' })
  @Field(() => InventoryLot, { nullable: true })
  inventoryLot?: Relation<InventoryLot>;

  /** Costo unitario de la unidad. */
  @Column({
    name: 'unit_cost',
    type: 'numeric',
    precision: 15,
    scale: 4,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  unitCost?: number;

  /** Indica si la unidad está disponible para la venta. */
  @Column({ name: 'is_available', type: 'boolean', default: true })
  @Field(() => Boolean)
  isAvailable: boolean;

  /** Fecha/hora en que la unidad fue vendida. */
  @Column({ name: 'sold_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  soldAt?: Date;

  /** Fecha/hora en que la unidad fue devuelta. */
  @Column({ name: 'returned_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  returnedAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
