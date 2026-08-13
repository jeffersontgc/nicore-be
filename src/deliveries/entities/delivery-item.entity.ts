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
import { SalesOrderItem } from '../../sales/entities/sales-order-item.entity';
import { SaleItem } from '../../sales/entities/sale-item.entity';
import { Delivery } from './delivery.entity';

/**
 * Línea de artículo de una entrega (tabla `delivery_items`).
 * Detalla qué variante de producto y qué cantidad se despacha en la entrega,
 * con el vínculo opcional a la línea de venta o de orden de venta de origen.
 */
@Entity({ name: 'delivery_items' })
@ObjectType()
export class DeliveryItem {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'delivery_id', type: 'bigint' })
  @HideField()
  deliveryId: number;

  /** Entrega a la que pertenece la línea. */
  @ManyToOne(() => Delivery, (delivery) => delivery.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'delivery_id' })
  @Field(() => Delivery)
  delivery: Relation<Delivery>;

  @Column({ name: 'sale_item_id', type: 'bigint', nullable: true })
  @HideField()
  saleItemId?: number;

  /** Línea de venta de origen de la entrega. */
  @ManyToOne(() => SaleItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sale_item_id' })
  @Field(() => SaleItem, { nullable: true })
  saleItem?: Relation<SaleItem>;

  @Column({ name: 'sales_order_item_id', type: 'bigint', nullable: true })
  @HideField()
  salesOrderItemId?: number;

  /** Línea de orden de venta de origen de la entrega. */
  @ManyToOne(() => SalesOrderItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sales_order_item_id' })
  @Field(() => SalesOrderItem, { nullable: true })
  salesOrderItem?: Relation<SalesOrderItem>;

  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto despachada. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Cantidad despachada. */
  @Column({ name: 'quantity', type: 'numeric', precision: 15, scale: 3 })
  @Field(() => Float)
  quantity: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
