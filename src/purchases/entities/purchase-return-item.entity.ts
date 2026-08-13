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
import { PurchaseItem } from './purchase-item.entity';
import { PurchaseReturn } from './purchase-return.entity';

/**
 * Renglón (ítem) de una devolución de compra. Puede referenciar el renglón
 * original de la compra o registrarse de forma independiente.
 */
@Entity({ name: 'purchase_return_items' })
@ObjectType()
export class PurchaseReturnItem {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK a la devolución padre. */
  @Column({ name: 'purchase_return_id', type: 'bigint' })
  @HideField()
  purchaseReturnId: number;

  /** Devolución a la que pertenece el renglón. */
  @ManyToOne(() => PurchaseReturn, (purchaseReturn) => purchaseReturn.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'purchase_return_id' })
  @Field(() => PurchaseReturn)
  purchaseReturn: Relation<PurchaseReturn>;

  /** FK al renglón de compra original. */
  @Column({ name: 'purchase_item_id', type: 'bigint', nullable: true })
  @HideField()
  purchaseItemId?: number;

  /** Renglón de compra original (si aplica). */
  @ManyToOne(() => PurchaseItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'purchase_item_id' })
  @Field(() => PurchaseItem, { nullable: true })
  purchaseItem?: Relation<PurchaseItem>;

  /** FK a la variante de producto devuelta. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto devuelta. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Cantidad devuelta. */
  @Column({ type: 'numeric', precision: 15, scale: 3 })
  @Field(() => Float)
  quantity: number;

  /** Costo unitario de la devolución. */
  @Column({ name: 'unit_cost', type: 'numeric', precision: 15, scale: 4 })
  @Field(() => Float)
  unitCost: number;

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

  /** Motivo específico de la devolución del renglón. */
  @Column({ name: 'reason', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reason?: string;
}
