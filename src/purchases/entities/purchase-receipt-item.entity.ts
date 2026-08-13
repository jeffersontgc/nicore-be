import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { InventoryLot } from '../../inventory/entities/inventory-lot.entity';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { PurchaseOrderItem } from './purchase-order-item.entity';
import { PurchaseReceipt } from './purchase-receipt.entity';

/**
 * Renglón (ítem) de una recepción de mercadería. Puede vincularse al
 * renglón de la orden de compra y al lote de inventario generado.
 */
@Entity({ name: 'purchase_receipt_items' })
@ObjectType()
export class PurchaseReceiptItem {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK a la recepción padre. */
  @Column({ name: 'purchase_receipt_id', type: 'bigint' })
  @HideField()
  purchaseReceiptId: number;

  /** Recepción a la que pertenece el renglón. */
  @ManyToOne(() => PurchaseReceipt, (receipt) => receipt.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'purchase_receipt_id' })
  @Field(() => PurchaseReceipt)
  purchaseReceipt: Relation<PurchaseReceipt>;

  /** FK al renglón de la orden de compra de origen. */
  @Column({ name: 'purchase_order_item_id', type: 'bigint', nullable: true })
  @HideField()
  purchaseOrderItemId?: number;

  /** Renglón de la orden de compra de origen (si aplica). */
  @ManyToOne(() => PurchaseOrderItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'purchase_order_item_id' })
  @Field(() => PurchaseOrderItem, { nullable: true })
  purchaseOrderItem?: Relation<PurchaseOrderItem>;

  /** FK a la variante de producto recibida. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto recibida. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Cantidad recibida. */
  @Column({
    name: 'received_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
  })
  @Field(() => Float)
  receivedQuantity: number;

  /** Costo unitario de recepción. */
  @Column({ name: 'unit_cost', type: 'numeric', precision: 15, scale: 4 })
  @Field(() => Float)
  unitCost: number;

  /** FK al lote de inventario generado. */
  @Column({ name: 'inventory_lot_id', type: 'bigint', nullable: true })
  @HideField()
  inventoryLotId?: number;

  /** Lote de inventario generado por la recepción (si aplica). */
  @ManyToOne(() => InventoryLot, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'inventory_lot_id' })
  @Field(() => InventoryLot, { nullable: true })
  inventoryLot?: Relation<InventoryLot>;

  /** Número de lote del proveedor. */
  @Column({
    name: 'batch_number',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  batchNumber?: string;

  /** Fecha de vencimiento del lote. */
  @Column({ name: 'expiration_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  expirationDate?: string;

  /** Notas del renglón. */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;
}
