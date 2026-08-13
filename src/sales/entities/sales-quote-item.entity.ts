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
import { SalesQuote } from './sales-quote.entity';

/**
 * Renglón (ítem) de una cotización de venta.
 * Guarda un snapshot del producto (nombre, sku) y sus montos.
 */
@Entity({ name: 'sales_quote_items' })
@ObjectType()
export class SalesQuoteItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del renglón */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'quote_id', type: 'bigint' })
  @HideField()
  quoteId: number;

  /** Cotización a la que pertenece el renglón */
  @ManyToOne(() => SalesQuote, (quote) => quote.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'quote_id' })
  @Field(() => SalesQuote)
  quote: Relation<SalesQuote>;

  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto cotizada */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Nombre del producto al momento de cotizar */
  @Column({ name: 'product_name', type: 'varchar', length: 255 })
  @Field(() => String)
  productName: string;

  /** SKU del producto al momento de cotizar */
  @Column({ type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  sku?: string;

  /** Cantidad cotizada */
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

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
