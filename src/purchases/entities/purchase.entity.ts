import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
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
import { JournalEntry } from '../../accounting/entities/journal-entry.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Store } from '../../stores/entities/store.entity';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { User } from '../../users/entities/user.entity';
import { PurchaseStatus, VatCreditStatus } from '../../utils/enums';
import { PurchaseItem } from './purchase-item.entity';
import { PurchaseOrder } from './purchase-order.entity';
import { PurchaseReceipt } from './purchase-receipt.entity';

/**
 * Compra (factura de proveedor). Documento contable de la adquisición de
 * mercadería; su número es único por sucursal y controla saldos pagados
 * y a crédito.
 */
@Entity({ name: 'purchases' })
@Index(['storeBranchId', 'purchaseNumber'], { unique: true })
@ObjectType()
export class Purchase {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la compra. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria de la compra. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal compradora. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde se registra la compra. */
  @ManyToOne(() => StoreBranch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** FK al proveedor. */
  @Column({ name: 'supplier_id', type: 'bigint' })
  @HideField()
  supplierId: number;

  /** Proveedor de la compra. */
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

  /** FK a la recepción de origen. */
  @Column({ name: 'purchase_receipt_id', type: 'bigint', nullable: true })
  @HideField()
  purchaseReceiptId?: number;

  /** Recepción de mercadería de origen (si aplica). */
  @ManyToOne(() => PurchaseReceipt, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'purchase_receipt_id' })
  @Field(() => PurchaseReceipt, { nullable: true })
  purchaseReceipt?: Relation<PurchaseReceipt>;

  /** FK al usuario que creó la compra. */
  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que creó la compra. */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  createdByUser: Relation<User>;

  /** Número de compra (único por sucursal). */
  @Column({ name: 'purchase_number', type: 'varchar', length: 50 })
  @Field(() => String)
  purchaseNumber: string;

  /** Número de factura del proveedor. */
  @Column({
    name: 'supplier_invoice_number',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  supplierInvoiceNumber?: string;

  /** Fecha de emisión del papel del proveedor. Nulo = la de registro. */
  @Column({ name: 'supplier_invoice_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  supplierInvoiceDate?: string;

  /** RUC del proveedor al registrar la compra (snapshot). */
  @Column({
    name: 'supplier_tax_id',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  supplierTaxId?: string;

  /** Nombre o razón social del proveedor al registrar la compra (snapshot). */
  @Column({
    name: 'supplier_name',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  supplierName?: string;

  /** Estado de la compra. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: PurchaseStatus,
    enumName: 'purchase_status',
    default: PurchaseStatus.DRAFT,
  })
  @Field(() => PurchaseStatus)
  status: PurchaseStatus;

  /** Fecha de la compra. */
  @Column({ name: 'purchase_date', type: 'date' })
  @Field(() => String)
  purchaseDate: string;

  /** Fecha de vencimiento del pago. */
  @Column({ name: 'due_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  dueDate?: string;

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

  /** Ajuste de redondeo del IVA para cuadrar con el papel (±1,00). */
  @Column({
    name: 'tax_adjustment',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  taxAdjustment: number;

  /** Si el IVA es crédito fiscal y, si no, por qué. Congelado al crear. */
  @Column({
    name: 'vat_credit_status',
    type: 'enum',
    enum: VatCreditStatus,
    enumName: 'vat_credit_status',
  })
  @Field(() => VatCreditStatus)
  vatCreditStatus: VatCreditStatus;

  /** Total de la compra. */
  @Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })
  @Field(() => Float)
  total: number;

  /** Total pagado hasta el momento. */
  @Column({
    name: 'paid_total',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  paidTotal: number;

  /** Retención IR hecha al proveedor (activa); baja lo pendiente. */
  @Column({
    name: 'withheld_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  withheldAmount: number;

  /** Monto a crédito con el proveedor: total − pagado − retenido. */
  @Column({
    name: 'credit_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  creditAmount: number;

  /** FK al asiento contable asociado. */
  @Column({
    name: 'accounting_journal_entry_id',
    type: 'bigint',
    nullable: true,
  })
  @HideField()
  accountingJournalEntryId?: number;

  /** Asiento contable asociado a la compra. */
  @ManyToOne(() => JournalEntry, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'accounting_journal_entry_id' })
  @Field(() => JournalEntry, { nullable: true })
  accountingJournalEntry?: Relation<JournalEntry>;

  /** Motivo de cancelación. */
  @Column({ name: 'cancellation_reason', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  cancellationReason?: string;

  /** Fecha y hora de contabilización. */
  @Column({ name: 'posted_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  postedAt?: Date;

  /** Renglones de la compra. */
  @OneToMany(() => PurchaseItem, (item) => item.purchase)
  @Field(() => [PurchaseItem], { nullable: true })
  items?: Relation<PurchaseItem>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
