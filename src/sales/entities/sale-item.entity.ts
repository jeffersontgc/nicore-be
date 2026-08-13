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
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { Sale } from './sale.entity';

/**
 * Renglón (ítem) de una venta.
 * Snapshot del producto (nombre, sku, barcode, costo) y sus montos.
 */
@Entity({ name: 'sale_items' })
@ObjectType()
export class SaleItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del renglón */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'sale_id', type: 'bigint' })
  @HideField()
  saleId: number;

  /** Venta a la que pertenece el renglón */
  @ManyToOne(() => Sale, (sale) => sale.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_id' })
  @Field(() => Sale)
  sale: Relation<Sale>;

  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto vendida */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Nombre del producto al momento de la venta */
  @Column({ name: 'product_name', type: 'varchar', length: 255 })
  @Field(() => String)
  productName: string;

  /** SKU del producto al momento de la venta */
  @Column({ type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  sku?: string;

  /** Código de barras del producto al momento de la venta */
  @Column({ type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  barcode?: string;

  /** Cantidad vendida */
  @Column({ type: 'numeric', precision: 15, scale: 3 })
  @Field(() => Float)
  quantity: number;

  /** Precio unitario aplicado */
  @Column({ name: 'unit_price', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  unitPrice: number;

  /** Monto de descuento del renglón */
  @Column({
    name: 'discount_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  discountAmount: number;

  /** Monto de impuestos del renglón */
  @Column({
    name: 'tax_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  taxAmount: number;

  /** Subtotal del renglón (sin impuestos) */
  @Column({ type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  subtotal: number;

  /** Total del renglón */
  @Column({ type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  total: number;

  /** Snapshot del costo del producto al momento de la venta */
  @Column({
    name: 'cost_price_snapshot',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  costPriceSnapshot?: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
