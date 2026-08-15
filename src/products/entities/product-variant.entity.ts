import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { ProductStatus, ProductTrackingType } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { ProductBarcode } from './product-barcode.entity';
import { Product } from './product.entity';
import { Unit } from './unit.entity';

/**
 * Variante de producto: unidad vendible con SKU, costos y precio base propios.
 * Sus códigos de barras viven en `product_barcodes`, porque son varios.
 */
@Entity({ name: 'product_variants' })
@ObjectType()
@Index(['storeId', 'sku'], { unique: true })
export class ProductVariant {
  /** Identificador numérico interno (nunca expuesto en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la variante. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la variante. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'product_id', type: 'bigint' })
  @HideField()
  productId: number;

  /** Producto al que pertenece la variante. */
  @ManyToOne(() => Product, (product) => product.variants, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'product_id' })
  @Field(() => Product)
  product: Relation<Product>;

  @Column({ name: 'unit_id', type: 'bigint', nullable: true })
  @HideField()
  unitId?: number;

  /** Unidad de medida de la variante. */
  @ManyToOne(() => Unit, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'unit_id' })
  @Field(() => Unit, { nullable: true })
  unit?: Relation<Unit>;

  /** SKU de la variante (único por tienda). */
  @Column({ name: 'sku', type: 'varchar', length: 100 })
  @Field(() => String)
  sku: string;

  /** Códigos de barras que resuelven a esta variante. */
  @OneToMany(() => ProductBarcode, (barcode) => barcode.productVariant)
  @Field(() => [ProductBarcode])
  barcodes: Relation<ProductBarcode[]>;

  /** Nombre de la variante. */
  @Column({ name: 'name', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  name?: string;

  /** Costo de la variante. */
  @Column({
    name: 'cost_price',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  costPrice: number;

  /** Precio base de venta de la variante. */
  @Column({
    name: 'base_price',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  basePrice: number;

  /** Peso de la variante. */
  @Column({
    name: 'weight',
    type: 'numeric',
    precision: 15,
    scale: 3,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  weight?: number;

  /** Estado de la variante. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: ProductStatus,
    enumName: 'product_status',
    default: ProductStatus.ACTIVE,
  })
  @Field(() => ProductStatus)
  status: ProductStatus;

  /** Tipo de trazabilidad de inventario (lotes, series, etc.). */
  @Column({
    name: 'tracking_type',
    type: 'enum',
    enum: ProductTrackingType,
    enumName: 'product_tracking_type',
    default: ProductTrackingType.NONE,
  })
  @Field(() => ProductTrackingType)
  trackingType: ProductTrackingType;

  /** Indica si es la variante por defecto del producto. */
  @Column({ name: 'is_default', type: 'boolean', default: false })
  @Field(() => Boolean)
  isDefault: boolean;

  /** Fecha de creación. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  /** Fecha de última actualización. */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;

  /** Fecha de borrado lógico. */
  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  @HideField()
  deletedAt?: Date;
}
