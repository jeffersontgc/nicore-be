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
import { SaleReturn } from './sale-return.entity';
import { SaleItem } from './sale-item.entity';

/**
 * Renglón (ítem) de una devolución de venta.
 * Referencia al renglón original de la venta y los montos devueltos.
 */
@Entity({ name: 'sale_return_items' })
@ObjectType()
export class SaleReturnItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'return_id', type: 'bigint' })
  @HideField()
  returnId: number;

  /** Devolución a la que pertenece el renglón */
  @ManyToOne(() => SaleReturn, (saleReturn) => saleReturn.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'return_id' })
  @Field(() => SaleReturn)
  saleReturn: Relation<SaleReturn>;

  @Column({ name: 'sale_item_id', type: 'bigint' })
  @HideField()
  saleItemId: number;

  /** Renglón original de la venta que se devuelve */
  @ManyToOne(() => SaleItem, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'sale_item_id' })
  @Field(() => SaleItem)
  saleItem: Relation<SaleItem>;

  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto devuelta */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Cantidad devuelta */
  @Column({ type: 'numeric', precision: 15, scale: 3 })
  @Field(() => Float)
  quantity: number;

  /** Precio unitario del renglón original */
  @Column({ name: 'unit_price', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  unitPrice: number;

  /** Monto de descuento revertido */
  @Column({
    name: 'discount_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  discountAmount: number;

  /** Monto de impuestos revertido */
  @Column({
    name: 'tax_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  taxAmount: number;

  /** Subtotal devuelto (sin impuestos) */
  @Column({ type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  subtotal: number;

  /** Total devuelto del renglón */
  @Column({ type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  total: number;
}
