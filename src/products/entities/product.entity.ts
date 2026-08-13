import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { ProductStatus, ProductType } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { Brand } from './brand.entity';
import { Category } from './category.entity';
import { ProductVariant } from './product-variant.entity';

/**
 * Producto o servicio del catálogo de una tienda.
 * Los precios, SKU y códigos de barras viven en sus variantes.
 */
@Entity({ name: 'products' })
@ObjectType()
export class Product {
  /** Identificador numérico interno (nunca expuesto en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del producto. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el producto. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'category_id', type: 'bigint', nullable: true })
  @HideField()
  categoryId?: number;

  /** Categoría del producto. */
  @ManyToOne(() => Category, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'category_id' })
  @Field(() => Category, { nullable: true })
  category?: Relation<Category>;

  @Column({ name: 'brand_id', type: 'bigint', nullable: true })
  @HideField()
  brandId?: number;

  /** Marca del producto. */
  @ManyToOne(() => Brand, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'brand_id' })
  @Field(() => Brand, { nullable: true })
  brand?: Relation<Brand>;

  /** Nombre del producto. */
  @Column({ name: 'name', type: 'varchar', length: 255 })
  @Field(() => String)
  name: string;

  /** Descripción del producto. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Tipo de producto (producto físico o servicio). */
  @Column({
    name: 'product_type',
    type: 'enum',
    enum: ProductType,
    enumName: 'product_type',
    default: ProductType.PRODUCT,
  })
  @Field(() => ProductType)
  productType: ProductType;

  /** Estado del producto. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: ProductStatus,
    enumName: 'product_status',
    default: ProductStatus.ACTIVE,
  })
  @Field(() => ProductStatus)
  status: ProductStatus;

  /** Indica si el producto maneja múltiples variantes. */
  @Column({ name: 'has_variants', type: 'boolean', default: false })
  @Field(() => Boolean)
  hasVariants: boolean;

  /** URL de la imagen del producto. */
  @Column({ name: 'image_url', type: 'varchar', length: 1000, nullable: true })
  @Field(() => String, { nullable: true })
  imageUrl?: string;

  /** Variantes del producto. */
  @OneToMany(() => ProductVariant, (variant) => variant.product)
  @Field(() => [ProductVariant], { nullable: true })
  variants?: Relation<ProductVariant>[];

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
