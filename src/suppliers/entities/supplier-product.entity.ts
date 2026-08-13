import { Field, Float, HideField, Int, ObjectType } from '@nestjs/graphql';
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
import { Supplier } from './supplier.entity';

/**
 * Catálogo de variantes de producto ofrecidas por un proveedor,
 * con SKU del proveedor, costos y condiciones de reabastecimiento.
 * Nota: esta tabla no tiene columna `uuid` en el SQL.
 */
@Entity({ name: 'supplier_products' })
@Index(['supplierId', 'productVariantId'], { unique: true })
@ObjectType()
export class SupplierProduct {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK interna al proveedor. */
  @Column({ name: 'supplier_id', type: 'bigint' })
  @HideField()
  supplierId: number;

  /** Proveedor que ofrece la variante de producto. */
  @ManyToOne(() => Supplier, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'supplier_id' })
  @Field(() => Supplier)
  supplier: Relation<Supplier>;

  /** FK interna a la variante de producto. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto ofrecida por el proveedor. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** SKU con el que el proveedor identifica el producto. */
  @Column({
    name: 'supplier_sku',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  supplierSku?: string;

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

  /** Costo vigente ofrecido por el proveedor. */
  @Column({
    name: 'current_cost',
    type: 'numeric',
    precision: 15,
    scale: 4,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  currentCost?: number;

  /** Cantidad mínima de pedido exigida por el proveedor. */
  @Column({
    name: 'minimum_order_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  minimumOrderQuantity?: number;

  /** Días de tiempo de entrega (lead time) del proveedor. */
  @Column({ name: 'lead_time_days', type: 'int', nullable: true })
  @Field(() => Int, { nullable: true })
  leadTimeDays?: number;

  /** Indica si es el proveedor preferido para esta variante. */
  @Column({ name: 'is_preferred', type: 'boolean', default: false })
  @Field(() => Boolean)
  isPreferred: boolean;

  /** Indica si la relación proveedor-producto está activa. */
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
