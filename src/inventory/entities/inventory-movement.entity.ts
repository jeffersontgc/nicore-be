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
import { PurchaseReceiptItem } from '../../purchases/entities/purchase-receipt-item.entity';
import { PurchaseReturnItem } from '../../purchases/entities/purchase-return-item.entity';
import { SaleItem } from '../../sales/entities/sale-item.entity';
import { SaleReturnItem } from '../../sales/entities/sale-return-item.entity';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { User } from '../../users/entities/user.entity';
import { InventoryMovementType } from '../../utils/enums';
import { InventoryAdjustmentItem } from './inventory-adjustment-item.entity';
import { InventoryLot } from './inventory-lot.entity';
import { InventoryReservation } from './inventory-reservation.entity';
import { InventorySerial } from './inventory-serial.entity';
import { StockTransferItem } from './stock-transfer-item.entity';

/**
 * Movimiento de inventario (kardex). Registra cada entrada/salida de
 * existencias con su origen documental (venta, compra, ajuste, traslado…).
 */
@Entity({ name: 'inventory_movements' })
@ObjectType()
export class InventoryMovement {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del movimiento. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria del movimiento. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal donde ocurre el movimiento. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde ocurre el movimiento. */
  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** FK a la variante de producto. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto movida. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Tipo de movimiento de inventario. */
  @Column({
    name: 'movement_type',
    type: 'enum',
    enum: InventoryMovementType,
    enumName: 'inventory_movement_type',
  })
  @Field(() => InventoryMovementType)
  movementType: InventoryMovementType;

  /** Cantidad del movimiento. */
  @Column({ name: 'quantity', type: 'numeric', precision: 15, scale: 3 })
  @Field(() => Float)
  quantity: number;

  /** Costo unitario aplicado al movimiento. */
  @Column({
    name: 'unit_cost',
    type: 'numeric',
    precision: 15,
    scale: 4,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  unitCost?: number;

  /** Existencia antes del movimiento. */
  @Column({
    name: 'quantity_before',
    type: 'numeric',
    precision: 15,
    scale: 3,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  quantityBefore?: number;

  /** Existencia después del movimiento. */
  @Column({
    name: 'quantity_after',
    type: 'numeric',
    precision: 15,
    scale: 3,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  quantityAfter?: number;

  /** FK al lote de inventario afectado. */
  @Column({ name: 'inventory_lot_id', type: 'bigint', nullable: true })
  @HideField()
  inventoryLotId?: number;

  /** Lote de inventario afectado. */
  @ManyToOne(() => InventoryLot, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'inventory_lot_id' })
  @Field(() => InventoryLot, { nullable: true })
  inventoryLot?: Relation<InventoryLot>;

  /** FK al serial de inventario afectado. */
  @Column({ name: 'inventory_serial_id', type: 'bigint', nullable: true })
  @HideField()
  inventorySerialId?: number;

  /** Serial de inventario afectado. */
  @ManyToOne(() => InventorySerial, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'inventory_serial_id' })
  @Field(() => InventorySerial, { nullable: true })
  inventorySerial?: Relation<InventorySerial>;

  /** FK al ítem de venta origen. */
  @Column({ name: 'sale_item_id', type: 'bigint', nullable: true })
  @HideField()
  saleItemId?: number;

  /** Ítem de venta que originó el movimiento. */
  @ManyToOne(() => SaleItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sale_item_id' })
  @Field(() => SaleItem, { nullable: true })
  saleItem?: Relation<SaleItem>;

  /** FK al ítem de devolución de venta origen. */
  @Column({ name: 'sale_return_item_id', type: 'bigint', nullable: true })
  @HideField()
  saleReturnItemId?: number;

  /** Ítem de devolución de venta que originó el movimiento. */
  @ManyToOne(() => SaleReturnItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sale_return_item_id' })
  @Field(() => SaleReturnItem, { nullable: true })
  saleReturnItem?: Relation<SaleReturnItem>;

  /** FK al ítem de recepción de compra origen. */
  @Column({ name: 'purchase_receipt_item_id', type: 'bigint', nullable: true })
  @HideField()
  purchaseReceiptItemId?: number;

  /** Ítem de recepción de compra que originó el movimiento. */
  @ManyToOne(() => PurchaseReceiptItem, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'purchase_receipt_item_id' })
  @Field(() => PurchaseReceiptItem, { nullable: true })
  purchaseReceiptItem?: Relation<PurchaseReceiptItem>;

  /** FK al ítem de devolución de compra origen. */
  @Column({ name: 'purchase_return_item_id', type: 'bigint', nullable: true })
  @HideField()
  purchaseReturnItemId?: number;

  /** Ítem de devolución de compra que originó el movimiento. */
  @ManyToOne(() => PurchaseReturnItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'purchase_return_item_id' })
  @Field(() => PurchaseReturnItem, { nullable: true })
  purchaseReturnItem?: Relation<PurchaseReturnItem>;

  /** FK al ítem de ajuste de inventario origen. */
  @Column({ name: 'adjustment_item_id', type: 'bigint', nullable: true })
  @HideField()
  adjustmentItemId?: number;

  /** Ítem de ajuste de inventario que originó el movimiento. */
  @ManyToOne(() => InventoryAdjustmentItem, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'adjustment_item_id' })
  @Field(() => InventoryAdjustmentItem, { nullable: true })
  adjustmentItem?: Relation<InventoryAdjustmentItem>;

  /** FK al ítem de traslado de stock origen. */
  @Column({ name: 'transfer_item_id', type: 'bigint', nullable: true })
  @HideField()
  transferItemId?: number;

  /** Ítem de traslado de stock que originó el movimiento. */
  @ManyToOne(() => StockTransferItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'transfer_item_id' })
  @Field(() => StockTransferItem, { nullable: true })
  transferItem?: Relation<StockTransferItem>;

  /** FK a la reserva de inventario origen. */
  @Column({ name: 'reservation_id', type: 'bigint', nullable: true })
  @HideField()
  reservationId?: number;

  /** Reserva de inventario que originó el movimiento. */
  @ManyToOne(() => InventoryReservation, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'reservation_id' })
  @Field(() => InventoryReservation, { nullable: true })
  reservation?: Relation<InventoryReservation>;

  /** FK al usuario que registró el movimiento. */
  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  /** Usuario que registró el movimiento. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User, { nullable: true })
  createdByUser?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
