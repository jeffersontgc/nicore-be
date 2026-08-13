import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { PurchaseItemTax } from './purchase-item-tax.entity';
import { Purchase } from './purchase.entity';

/**
 * Renglón (ítem) de una compra. Congela nombre y SKU del producto al
 * momento de registrar la compra.
 */
@Entity({ name: 'purchase_items' })
@ObjectType()
export class PurchaseItem {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del renglón. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la compra padre. */
  @Column({ name: 'purchase_id', type: 'bigint' })
  @HideField()
  purchaseId: number;

  /** Compra a la que pertenece el renglón. */
  @ManyToOne(() => Purchase, (purchase) => purchase.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'purchase_id' })
  @Field(() => Purchase)
  purchase: Relation<Purchase>;

  /** FK a la variante de producto comprada. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto comprada. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Nombre del producto al momento de la compra. */
  @Column({ name: 'product_name', type: 'varchar', length: 255 })
  @Field(() => String)
  productName: string;

  /** SKU del producto al momento de la compra. */
  @Column({ name: 'sku', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  sku?: string;

  /** Cantidad comprada. */
  @Column({ type: 'numeric', precision: 15, scale: 3 })
  @Field(() => Float)
  quantity: number;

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

  /** Impuestos aplicados al renglón. */
  @OneToMany(() => PurchaseItemTax, (tax) => tax.purchaseItem)
  @Field(() => [PurchaseItemTax], { nullable: true })
  taxes?: Relation<PurchaseItemTax>[];
}
