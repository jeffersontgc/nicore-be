import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { PurchaseOrder } from './purchase-order.entity';

/**
 * Renglón (ítem) de una orden de compra. Congela nombre y SKU del producto
 * al momento de crear la orden y controla cantidades ordenadas vs recibidas.
 */
@Entity({ name: 'purchase_order_items' })
@ObjectType()
export class PurchaseOrderItem {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del renglón. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la orden de compra padre. */
  @Column({ name: 'purchase_order_id', type: 'bigint' })
  @HideField()
  purchaseOrderId: number;

  /** Orden de compra a la que pertenece el renglón. */
  @ManyToOne(() => PurchaseOrder, (order) => order.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'purchase_order_id' })
  @Field(() => PurchaseOrder)
  purchaseOrder: Relation<PurchaseOrder>;

  /** FK a la variante de producto ordenada. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto ordenada. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Nombre del producto al momento de la orden. */
  @Column({ name: 'product_name', type: 'varchar', length: 255 })
  @Field(() => String)
  productName: string;

  /** SKU del producto al momento de la orden. */
  @Column({ name: 'sku', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  sku?: string;

  /** Cantidad ordenada. */
  @Column({
    name: 'ordered_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
  })
  @Field(() => Float)
  orderedQuantity: number;

  /** Cantidad recibida hasta el momento. */
  @Column({
    name: 'received_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 0,
  })
  @Field(() => Float)
  receivedQuantity: number;

  /** Costo unitario. */
  @Column({ name: 'unit_cost', type: 'numeric', precision: 15, scale: 4 })
  @Field(() => Float)
  unitCost: number;

  /** Monto de descuento del renglón. */
  @Column({
    name: 'discount_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  discountAmount: number;

  /** Monto de impuestos del renglón. */
  @Column({
    name: 'tax_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  taxAmount: number;

  /** Subtotal del renglón. */
  @Column({ type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  subtotal: number;

  /** Total del renglón. */
  @Column({ type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  total: number;
}
