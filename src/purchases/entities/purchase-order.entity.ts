import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { JournalEntry } from '../../accounting/entities/journal-entry.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Store } from '../../stores/entities/store.entity';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { User } from '../../users/entities/user.entity';
import { PurchaseOrderStatus } from '../../utils/enums';
import { PurchaseOrderItem } from './purchase-order-item.entity';

/**
 * Orden de compra emitida a un proveedor. Documento previo a la recepción
 * de mercadería; su número es único por sucursal.
 */
@Entity({ name: 'purchase_orders' })
@Index(['storeBranchId', 'orderNumber'], { unique: true })
@ObjectType()
export class PurchaseOrder {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la orden de compra. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria de la orden. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal emisora. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal que emite la orden. */
  @ManyToOne(() => StoreBranch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** FK al proveedor. */
  @Column({ name: 'supplier_id', type: 'bigint' })
  @HideField()
  supplierId: number;

  /** Proveedor al que se emite la orden. */
  @ManyToOne(() => Supplier, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'supplier_id' })
  @Field(() => Supplier)
  supplier: Relation<Supplier>;

  /** FK al usuario que creó la orden. */
  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que creó la orden. */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  createdByUser: Relation<User>;

  /** FK al usuario que aprobó la orden. */
  @Column({ name: 'approved_by', type: 'bigint', nullable: true })
  @HideField()
  approvedBy?: number;

  /** Usuario que aprobó la orden. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'approved_by' })
  @Field(() => User, { nullable: true })
  approvedByUser?: Relation<User>;

  /** Número de orden (único por sucursal). */
  @Column({ name: 'order_number', type: 'varchar', length: 50 })
  @Field(() => String)
  orderNumber: string;

  /** Estado de la orden de compra. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: PurchaseOrderStatus,
    enumName: 'purchase_order_status',
    default: PurchaseOrderStatus.DRAFT,
  })
  @Field(() => PurchaseOrderStatus)
  status: PurchaseOrderStatus;

  /** Fecha de emisión de la orden. */
  @Column({ name: 'order_date', type: 'date' })
  @Field(() => String)
  orderDate: string;

  /** Fecha esperada de recepción. */
  @Column({ name: 'expected_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  expectedDate?: string;

  /** Referencia del proveedor (cotización, número externo, etc.). */
  @Column({
    name: 'supplier_reference',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  supplierReference?: string;

  /** Código de moneda ISO 4217. */
  @Column({ name: 'currency_code', type: 'varchar', length: 3, default: 'USD' })
  @Field(() => String)
  currencyCode: string;

  /** Tipo de cambio aplicado. */
  @Column({
    name: 'exchange_rate',
    type: 'numeric',
    precision: 18,
    scale: 6,
    default: 1,
  })
  @Field(() => Float)
  exchangeRate: number;

  /** Subtotal antes de descuentos e impuestos. */
  @Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })
  @Field(() => Float)
  subtotal: number;

  /** Total de descuentos. */
  @Column({
    name: 'discount_total',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  discountTotal: number;

  /** Total de impuestos. */
  @Column({
    name: 'tax_total',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  taxTotal: number;

  /** Total de la orden. */
  @Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })
  @Field(() => Float)
  total: number;

  /** Notas internas. */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  /** FK al asiento contable asociado (sin FK declarada en el SQL). */
  @Column({
    name: 'accounting_journal_entry_id',
    type: 'bigint',
    nullable: true,
  })
  @HideField()
  accountingJournalEntryId?: number;

  /** Asiento contable asociado a la orden. */
  @ManyToOne(() => JournalEntry, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'accounting_journal_entry_id' })
  @Field(() => JournalEntry, { nullable: true })
  accountingJournalEntry?: Relation<JournalEntry>;

  /** Fecha y hora de aprobación. */
  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  approvedAt?: Date;

  /** Renglones de la orden de compra. */
  @OneToMany(() => PurchaseOrderItem, (item) => item.purchaseOrder)
  @Field(() => [PurchaseOrderItem], { nullable: true })
  items?: Relation<PurchaseOrderItem>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  @HideField()
  deletedAt?: Date;
}
