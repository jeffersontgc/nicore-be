import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Store } from '../../stores/entities/store.entity';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { User } from '../../users/entities/user.entity';
import { PurchaseReceiptStatus } from '../../utils/enums';
import { PurchaseOrder } from './purchase-order.entity';
import { PurchaseReceiptItem } from './purchase-receipt-item.entity';

/**
 * Recepción de mercadería de un proveedor. Puede originarse de una orden
 * de compra; su número es único por sucursal.
 */
@Entity({ name: 'purchase_receipts' })
@Index(['storeBranchId', 'receiptNumber'], { unique: true })
@ObjectType()
export class PurchaseReceipt {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la recepción. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria de la recepción. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal receptora. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal que recibe la mercadería. */
  @ManyToOne(() => StoreBranch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** FK al proveedor. */
  @Column({ name: 'supplier_id', type: 'bigint' })
  @HideField()
  supplierId: number;

  /** Proveedor que entrega la mercadería. */
  @ManyToOne(() => Supplier, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'supplier_id' })
  @Field(() => Supplier)
  supplier: Relation<Supplier>;

  /** FK a la orden de compra de origen. */
  @Column({ name: 'purchase_order_id', type: 'bigint', nullable: true })
  @HideField()
  purchaseOrderId?: number;

  /** Orden de compra de origen (si aplica). */
  @ManyToOne(() => PurchaseOrder, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'purchase_order_id' })
  @Field(() => PurchaseOrder, { nullable: true })
  purchaseOrder?: Relation<PurchaseOrder>;

  /** Número de recepción (único por sucursal). */
  @Column({ name: 'receipt_number', type: 'varchar', length: 50 })
  @Field(() => String)
  receiptNumber: string;

  /** Estado de la recepción. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: PurchaseReceiptStatus,
    enumName: 'purchase_receipt_status',
    default: PurchaseReceiptStatus.DRAFT,
  })
  @Field(() => PurchaseReceiptStatus)
  status: PurchaseReceiptStatus;

  /** Referencia de entrega del proveedor (guía, remisión, etc.). */
  @Column({
    name: 'supplier_delivery_reference',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  supplierDeliveryReference?: string;

  /** FK al usuario que recibió la mercadería. */
  @Column({ name: 'received_by', type: 'bigint' })
  @HideField()
  receivedBy: number;

  /** Usuario que recibió la mercadería. */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'received_by' })
  @Field(() => User)
  receivedByUser: Relation<User>;

  /** Fecha y hora de recepción. */
  @Column({ name: 'received_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  receivedAt?: Date;

  /** Notas internas. */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  /** Renglones de la recepción. */
  @OneToMany(() => PurchaseReceiptItem, (item) => item.purchaseReceipt)
  @Field(() => [PurchaseReceiptItem], { nullable: true })
  items?: Relation<PurchaseReceiptItem>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
