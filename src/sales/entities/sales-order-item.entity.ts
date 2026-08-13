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
import { SalesOrder } from './sales-order.entity';

/**
 * Renglón (ítem) de una orden de venta.
 * Registra la cantidad pedida y la cantidad ya cumplida (fulfilled).
 */
@Entity({ name: 'sales_order_items' })
@ObjectType()
export class SalesOrderItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del renglón */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'order_id', type: 'bigint' })
  @HideField()
  orderId: number;

  /** Orden a la que pertenece el renglón */
  @ManyToOne(() => SalesOrder, (order) => order.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  @Field(() => SalesOrder)
  order: Relation<SalesOrder>;

  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto pedida */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Nombre del producto al momento del pedido */
  @Column({ name: 'product_name', type: 'varchar', length: 255 })
  @Field(() => String)
  productName: string;

  /** SKU del producto al momento del pedido */
  @Column({ type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  sku?: string;

  /** Cantidad pedida */
  @Column({ type: 'numeric', precision: 15, scale: 3 })
  @Field(() => Float)
  quantity: number;

  /** Cantidad ya cumplida/entregada */
  @Column({
    name: 'fulfilled_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 0,
  })
  @Field(() => Float)
  fulfilledQuantity: number;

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
}
