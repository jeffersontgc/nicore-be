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
import { Employee } from '../../employees/entities/employee.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Store } from '../../stores/entities/store.entity';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { User } from '../../users/entities/user.entity';
import { ExpenseStatus, VatCreditStatus } from '../../utils/enums';
import { ExpenseItem } from './expense-item.entity';
import { ExpensePayment } from './expense-payment.entity';

/**
 * Gasto (documento de egreso) de una tienda. Puede estar asociado a un
 * proveedor o a un empleado, tiene líneas de detalle, pagos y opcionalmente
 * un asiento contable.
 */
@Entity({ name: 'expenses' })
@Index(['storeId', 'expenseNumber'], { unique: true })
@ObjectType()
export class Expense {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del gasto. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda dueña del gasto. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda dueña del gasto. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal donde se registró el gasto. */
  @Column({ name: 'store_branch_id', type: 'bigint', nullable: true })
  @HideField()
  storeBranchId?: number;

  /** Sucursal donde se registró el gasto. */
  @ManyToOne(() => StoreBranch, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch, { nullable: true })
  storeBranch?: Relation<StoreBranch>;

  /** FK al proveedor asociado al gasto. */
  @Column({ name: 'supplier_id', type: 'bigint', nullable: true })
  @HideField()
  supplierId?: number;

  /** Proveedor asociado al gasto. */
  @ManyToOne(() => Supplier, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'supplier_id' })
  @Field(() => Supplier, { nullable: true })
  supplier?: Relation<Supplier>;

  /** FK al empleado asociado al gasto (ej. reembolsos). */
  @Column({ name: 'employee_id', type: 'bigint', nullable: true })
  @HideField()
  employeeId?: number;

  /** Empleado asociado al gasto. */
  @ManyToOne(() => Employee, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee, { nullable: true })
  employee?: Relation<Employee>;

  /** FK al usuario que creó el gasto. */
  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que creó el gasto. */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  creator: Relation<User>;

  /** FK al usuario que aprobó el gasto. */
  @Column({ name: 'approved_by', type: 'bigint', nullable: true })
  @HideField()
  approvedBy?: number;

  /** Usuario que aprobó el gasto. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'approved_by' })
  @Field(() => User, { nullable: true })
  approver?: Relation<User>;

  /** Número de documento del gasto (único por tienda). */
  @Column({ name: 'expense_number', type: 'varchar', length: 50 })
  @Field(() => String)
  expenseNumber: string;

  /** Estado del gasto. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: ExpenseStatus,
    enumName: 'expense_status',
    default: ExpenseStatus.DRAFT,
  })
  @Field(() => ExpenseStatus)
  status: ExpenseStatus;

  /** Fecha del gasto. */
  @Column({ name: 'expense_date', type: 'date' })
  @Field(() => String)
  expenseDate: string;

  /** Fecha de emisión del papel del emisor. Nulo = la del gasto. */
  @Column({ name: 'vendor_document_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  vendorDocumentDate?: string;

  /** RUC del emisor del documento (snapshot o tecleado). */
  @Column({
    name: 'vendor_tax_id',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  vendorTaxId?: string;

  /** Nombre o razón social del emisor del documento (snapshot o tecleado). */
  @Column({ name: 'vendor_name', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  vendorName?: string;

  /** Ajuste de redondeo del IVA para cuadrar con el papel (±1,00). */
  @Column({
    name: 'tax_adjustment',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  taxAdjustment: number;

  /** Si el IVA es crédito fiscal y, si no, por qué. */
  @Column({
    name: 'vat_credit_status',
    type: 'enum',
    enum: VatCreditStatus,
    enumName: 'vat_credit_status',
  })
  @Field(() => VatCreditStatus)
  vatCreditStatus: VatCreditStatus;

  /** Fecha de vencimiento del gasto. */
  @Column({ name: 'due_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  dueDate?: string;

  /** Código de moneda ISO 4217 del gasto. */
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

  /** Subtotal del gasto (sin impuestos). */
  @Column({
    name: 'subtotal',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  subtotal: number;

  /** Total de impuestos del gasto. */
  @Column({
    name: 'tax_total',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  taxTotal: number;

  /** Total del gasto (subtotal + impuestos). */
  @Column({
    name: 'total',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  total: number;

  /** Total pagado a la fecha. */
  @Column({
    name: 'paid_total',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  paidTotal: number;

  /** Retención IR hecha al proveedor (activa); baja lo pendiente. */
  @Column({
    name: 'withheld_amount',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  withheldAmount: number;

  /** Saldo pendiente de pago: total − pagado − retenido. */
  @Column({
    name: 'outstanding_amount',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  outstandingAmount: number;

  /** FK al asiento contable generado por el gasto. */
  @Column({
    name: 'accounting_journal_entry_id',
    type: 'bigint',
    nullable: true,
  })
  @HideField()
  accountingJournalEntryId?: number;

  /** Asiento contable generado por el gasto. */
  @ManyToOne(() => JournalEntry, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'accounting_journal_entry_id' })
  @Field(() => JournalEntry, { nullable: true })
  accountingJournalEntry?: Relation<JournalEntry>;

  /** Referencia del proveedor (número de factura, etc.). */
  @Column({
    name: 'vendor_reference',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  vendorReference?: string;

  /** Descripción del gasto. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Fecha y hora de aprobación del gasto. */
  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  approvedAt?: Date;

  /** Fecha y hora de contabilización del gasto. */
  @Column({ name: 'posted_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  postedAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  @HideField()
  deletedAt?: Date;

  /** Líneas de detalle del gasto. */
  @OneToMany(() => ExpenseItem, (item) => item.expense)
  @Field(() => [ExpenseItem], { nullable: true })
  items?: Relation<ExpenseItem>[];

  /** Pagos aplicados al gasto. */
  @OneToMany(() => ExpensePayment, (payment) => payment.expense)
  @Field(() => [ExpensePayment], { nullable: true })
  payments?: Relation<ExpensePayment>[];
}
