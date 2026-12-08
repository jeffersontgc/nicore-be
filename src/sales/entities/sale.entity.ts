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
import { DocumentType, SaleSource, SaleStatus } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Customer } from '../../customers/entities/customer.entity';
import { User } from '../../users/entities/user.entity';
import { UserTenant } from '../../users/entities/user-tenant.entity';
import { PriceList } from '../../products/entities/price-list.entity';
import { JournalEntry } from '../../accounting/entities/journal-entry.entity';
import { CashRegisterSession } from '../../cash-registers/entities/cash-register-session.entity';
import { SalesOrder } from './sales-order.entity';
import { SalesQuote } from './sales-quote.entity';
import { SaleItem } from './sale-item.entity';

/**
 * Venta (transacción concretada).
 * Documento central del punto de venta: totales, snapshot de cliente,
 * moneda, pagos y vínculo con la orden/cotización de origen.
 */
@Entity({ name: 'sales' })
@ObjectType()
@Index(['storeBranchId', 'saleNumber'], { unique: true })
export class Sale {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la venta */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda donde se registró la venta */
  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde se registró la venta */
  @ManyToOne(() => StoreBranch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  @Column({ name: 'customer_id', type: 'bigint', nullable: true })
  @HideField()
  customerId?: number;

  /** Cliente de la venta (opcional, ventas de mostrador pueden no tenerlo) */
  @ManyToOne(() => Customer, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'customer_id' })
  @Field(() => Customer, { nullable: true })
  customer?: Relation<Customer>;

  @Column({ name: 'order_id', type: 'bigint', nullable: true })
  @HideField()
  orderId?: number;

  /** Orden de venta de origen (si aplica) */
  @ManyToOne(() => SalesOrder, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'order_id' })
  @Field(() => SalesOrder, { nullable: true })
  order?: Relation<SalesOrder>;

  @Column({ name: 'quote_id', type: 'bigint', nullable: true })
  @HideField()
  quoteId?: number;

  /** Cotización de origen (si aplica) */
  @ManyToOne(() => SalesQuote, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'quote_id' })
  @Field(() => SalesQuote, { nullable: true })
  quote?: Relation<SalesQuote>;

  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que registró la venta */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  createdByUser: Relation<User>;

  @Column({ name: 'user_tenant_id', type: 'bigint', nullable: true })
  @HideField()
  userTenantId?: number;

  /** Vínculo usuario-tenant que originó la venta */
  @ManyToOne(() => UserTenant, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_tenant_id' })
  @Field(() => UserTenant, { nullable: true })
  userTenant?: Relation<UserTenant>;

  /** Número correlativo de la venta (único por sucursal) */
  @Column({ name: 'sale_number', type: 'varchar', length: 50 })
  @Field(() => String)
  saleNumber: string;

  /** Canal de origen de la venta */
  @Column({
    name: 'source',
    type: 'enum',
    enum: SaleSource,
    enumName: 'sale_source',
    default: SaleSource.POS,
  })
  @Field(() => SaleSource)
  source: SaleSource;

  /** Estado de la venta */
  @Column({
    name: 'status',
    type: 'enum',
    enum: SaleStatus,
    enumName: 'sale_status',
    default: SaleStatus.COMPLETED,
  })
  @Field(() => SaleStatus)
  status: SaleStatus;

  /** Tipo de documento emitido */
  @Column({
    name: 'document_type',
    type: 'enum',
    enum: DocumentType,
    enumName: 'document_type',
    default: DocumentType.RECEIPT,
  })
  @Field(() => DocumentType)
  documentType: DocumentType;

  /** Serie de la factura. Solo si `documentType = INVOICE`. */
  @Column({
    name: 'invoice_series',
    type: 'varchar',
    length: 5,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  invoiceSeries?: string | null;

  /** Copia de la autorización DGI vigente al emitir la factura. */
  @Column({
    name: 'dgi_authorization_number',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  dgiAuthorizationNumber?: string | null;

  /** Fecha de la autorización copiada, `YYYY-MM-DD`. */
  @Column({ name: 'dgi_authorization_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  dgiAuthorizationDate?: string | null;

  @Column({ name: 'price_list_id', type: 'bigint', nullable: true })
  @HideField()
  priceListId?: number;

  /** Lista de precios aplicada */
  @ManyToOne(() => PriceList, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'price_list_id' })
  @Field(() => PriceList, { nullable: true })
  priceList?: Relation<PriceList>;

  /** Snapshot del nombre del cliente al momento de la venta */
  @Column({
    name: 'customer_name',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  customerName?: string;

  /** Snapshot del identificador fiscal del cliente */
  @Column({
    name: 'customer_tax_id',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  customerTaxId?: string;

  /** Snapshot del email del cliente */
  @Column({
    name: 'customer_email',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  customerEmail?: string;

  /** Snapshot del teléfono del cliente */
  @Column({
    name: 'customer_phone',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  customerPhone?: string;

  /** Código de moneda ISO 4217 */
  @Column({ name: 'currency_code', type: 'varchar', length: 3, default: 'USD' })
  @Field(() => String)
  currencyCode: string;

  /** Tasa de cambio aplicada */
  @Column({
    name: 'exchange_rate',
    type: 'numeric',
    precision: 18,
    scale: 6,
    default: 1,
  })
  @Field(() => Float)
  exchangeRate: number;

  /** Subtotal antes de descuentos e impuestos */
  @Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })
  @Field(() => Float)
  subtotal: number;

  /** Total de descuentos aplicados */
  @Column({
    name: 'discount_total',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  discountTotal: number;

  /** Total de impuestos */
  @Column({
    name: 'tax_total',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  taxTotal: number;

  /** Total final de la venta */
  @Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })
  @Field(() => Float)
  total: number;

  /** Total pagado por el cliente */
  @Column({
    name: 'paid_total',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  paidTotal: number;

  /** Vuelto/cambio entregado */
  @Column({
    name: 'change_total',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  changeTotal: number;

  /** Monto vendido a crédito */
  @Column({
    name: 'credit_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  creditAmount: number;

  @Column({
    name: 'accounting_journal_entry_id',
    type: 'bigint',
    nullable: true,
  })
  @HideField()
  accountingJournalEntryId?: number;

  /** Asiento contable generado por la venta */
  @ManyToOne(() => JournalEntry, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'accounting_journal_entry_id' })
  @Field(() => JournalEntry, { nullable: true })
  accountingJournalEntry?: Relation<JournalEntry>;

  /** Motivo de cancelación (si la venta fue cancelada) */
  @Column({ name: 'cancellation_reason', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  cancellationReason?: string;

  /**
   * Nota que el cajero escribe mientras vende.
   *
   * No es lo mismo que `cancellationReason`, que explica por qué se anuló: esta
   * acompaña a la venta viva —"pasa a retirar el jueves", "pidió factura"— y
   * sale en el ticket. Migración `1756100000000-PosWritePath`.
   */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  @Column({ name: 'cash_session_id', type: 'bigint', nullable: true })
  @HideField()
  cashSessionId?: number;

  /**
   * Turno de caja en el que se registró la venta.
   *
   * Es lo que permite que el cierre enseñe el desglose por método de pago: la
   * tarjeta y la transferencia no dejan movimiento de caja —no tocan la
   * gaveta— así que sin este enlace habría que adivinarlas por rango de horas.
   */
  @ManyToOne(() => CashRegisterSession, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'cash_session_id' })
  @Field(() => CashRegisterSession, { nullable: true })
  cashSession?: Relation<CashRegisterSession>;

  /** Fecha/hora en que la venta se completó */
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  completedAt?: Date;

  /** Renglones de la venta */
  @OneToMany(() => SaleItem, (item) => item.sale)
  @Field(() => [SaleItem], { nullable: true })
  items?: Relation<SaleItem>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
