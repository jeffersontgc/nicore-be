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
import { SalesQuoteStatus } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Customer } from '../../customers/entities/customer.entity';
import { User } from '../../users/entities/user.entity';
import { UserTenant } from '../../users/entities/user-tenant.entity';
import { PriceList } from '../../products/entities/price-list.entity';
import { SalesQuoteItem } from './sales-quote-item.entity';

/**
 * Cotización de venta emitida a un cliente.
 * Documento previo a la orden/venta con vigencia y totales calculados.
 */
@Entity({ name: 'sales_quotes' })
@ObjectType()
@Index(['storeBranchId', 'quoteNumber'], { unique: true })
export class SalesQuote {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la cotización */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la cotización */
  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde se generó la cotización */
  @ManyToOne(() => StoreBranch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  @Column({ name: 'customer_id', type: 'bigint', nullable: true })
  @HideField()
  customerId?: number;

  /** Cliente al que se cotiza (opcional) */
  @ManyToOne(() => Customer, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'customer_id' })
  @Field(() => Customer, { nullable: true })
  customer?: Relation<Customer>;

  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que creó la cotización */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  createdByUser: Relation<User>;

  @Column({ name: 'user_tenant_id', type: 'bigint', nullable: true })
  @HideField()
  userTenantId?: number;

  /** Vínculo usuario-tenant que originó la cotización */
  @ManyToOne(() => UserTenant, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_tenant_id' })
  @Field(() => UserTenant, { nullable: true })
  userTenant?: Relation<UserTenant>;

  /** Número correlativo de la cotización (único por sucursal) */
  @Column({ name: 'quote_number', type: 'varchar', length: 50 })
  @Field(() => String)
  quoteNumber: string;

  /** Estado de la cotización */
  @Column({
    name: 'status',
    type: 'enum',
    enum: SalesQuoteStatus,
    enumName: 'sales_quote_status',
    default: SalesQuoteStatus.DRAFT,
  })
  @Field(() => SalesQuoteStatus)
  status: SalesQuoteStatus;

  /** Fecha de vigencia de la cotización (YYYY-MM-DD) */
  @Column({ name: 'valid_until', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  validUntil?: string;

  @Column({ name: 'price_list_id', type: 'bigint', nullable: true })
  @HideField()
  priceListId?: number;

  /** Lista de precios aplicada */
  @ManyToOne(() => PriceList, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'price_list_id' })
  @Field(() => PriceList, { nullable: true })
  priceList?: Relation<PriceList>;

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

  /** Total final de la cotización */
  @Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })
  @Field(() => Float)
  total: number;

  /** Notas internas o para el cliente */
  @Column({ type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  /** Renglones de la cotización */
  @OneToMany(() => SalesQuoteItem, (item) => item.quote)
  @Field(() => [SalesQuoteItem], { nullable: true })
  items?: Relation<SalesQuoteItem>[];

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
