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
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Store } from '../../stores/entities/store.entity';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { User } from '../../users/entities/user.entity';
import { PurchaseReturnStatus, VatCreditStatus } from '../../utils/enums';
import { PurchaseReturnItem } from './purchase-return-item.entity';
import { Purchase } from './purchase.entity';

/**
 * Devolución de mercadería a un proveedor. Su número es único por sucursal y
 * puede originarse (o no) en una compra previa.
 */
@Entity({ name: 'purchase_returns' })
@Index(['storeBranchId', 'returnNumber'], { unique: true })
@ObjectType()
export class PurchaseReturn {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la devolución. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria de la devolución. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal que devuelve. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde se registra la devolución. */
  @ManyToOne(() => StoreBranch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** FK al proveedor. */
  @Column({ name: 'supplier_id', type: 'bigint' })
  @HideField()
  supplierId: number;

  /** Proveedor al que se devuelve la mercadería. */
  @ManyToOne(() => Supplier, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'supplier_id' })
  @Field(() => Supplier)
  supplier: Relation<Supplier>;

  /** FK a la compra de origen. */
  @Column({ name: 'purchase_id', type: 'bigint', nullable: true })
  @HideField()
  purchaseId?: number;

  /** Compra de origen (si aplica). */
  @ManyToOne(() => Purchase, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'purchase_id' })
  @Field(() => Purchase, { nullable: true })
  purchase?: Relation<Purchase>;

  /** Número de devolución (único por sucursal). */
  @Column({ name: 'return_number', type: 'varchar', length: 50 })
  @Field(() => String)
  returnNumber: string;

  /** Estado de la devolución. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: PurchaseReturnStatus,
    enumName: 'purchase_return_status',
    default: PurchaseReturnStatus.DRAFT,
  })
  @Field(() => PurchaseReturnStatus)
  status: PurchaseReturnStatus;

  /** Motivo de la devolución. */
  @Column({ name: 'reason', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  reason?: string;

  /** FK al usuario que creó la devolución. */
  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que creó la devolución. */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  createdByUser: Relation<User>;

  /** Fecha y hora de finalización de la devolución. */
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  completedAt?: Date;

  /** Subtotal antes de impuestos. */
  @Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })
  @Field(() => Float)
  subtotal: number;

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

  /**
   * Si el IVA devuelto era crédito fiscal. Nulo = devolución anterior a este
   * campo: el motor contable no la asienta.
   */
  @Column({
    name: 'vat_credit_status',
    type: 'enum',
    enum: VatCreditStatus,
    enumName: 'vat_credit_status',
    nullable: true,
  })
  @HideField()
  vatCreditStatus?: VatCreditStatus | null;

  /** Total de la devolución. */
  @Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })
  @Field(() => Float)
  total: number;

  /** Renglones de la devolución. */
  @OneToMany(() => PurchaseReturnItem, (item) => item.purchaseReturn)
  @Field(() => [PurchaseReturnItem], { nullable: true })
  items?: Relation<PurchaseReturnItem>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
