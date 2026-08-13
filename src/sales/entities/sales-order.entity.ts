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
import { SalesOrderStatus } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Customer } from '../../customers/entities/customer.entity';
import { User } from '../../users/entities/user.entity';
import { UserTenant } from '../../users/entities/user-tenant.entity';
import { PriceList } from '../../products/entities/price-list.entity';
import { SalesQuote } from './sales-quote.entity';
import { SalesOrderItem } from './sales-order-item.entity';

/**
 * Orden (pedido) de venta.
 * Puede originarse de una cotización y se cumple parcial o totalmente.
 */
@Entity({ name: 'sales_orders' })
@ObjectType()
@Index(['storeBranchId', 'orderNumber'], { unique: true })
export class SalesOrder {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la orden */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la orden */
  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde se generó la orden */
  @ManyToOne(() => StoreBranch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  @Column({ name: 'customer_id', type: 'bigint', nullable: true })
  @HideField()
  customerId?: number;

  /** Cliente de la orden (opcional) */
  @ManyToOne(() => Customer, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'customer_id' })
  @Field(() => Customer, { nullable: true })
  customer?: Relation<Customer>;

  @Column({ name: 'quote_id', type: 'bigint', nullable: true })
  @HideField()
  quoteId?: number;

  /** Cotización de origen (si la orden proviene de una cotización) */
  @ManyToOne(() => SalesQuote, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'quote_id' })
  @Field(() => SalesQuote, { nullable: true })
  quote?: Relation<SalesQuote>;

  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que creó la orden */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  createdByUser: Relation<User>;

  @Column({ name: 'user_tenant_id', type: 'bigint', nullable: true })
  @HideField()
  userTenantId?: number;

  /** Vínculo usuario-tenant que originó la orden */
  @ManyToOne(() => UserTenant, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_tenant_id' })
  @Field(() => UserTenant, { nullable: true })
  userTenant?: Relation<UserTenant>;

  /** Número correlativo de la orden (único por sucursal) */
  @Column({ name: 'order_number', type: 'varchar', length: 50 })
  @Field(() => String)
  orderNumber: string;

  /** Estado de la orden */
  @Column({
    name: 'status',
    type: 'enum',
    enum: SalesOrderStatus,
    enumName: 'sales_order_status',
    default: SalesOrderStatus.DRAFT,
  })
  @Field(() => SalesOrderStatus)
  status: SalesOrderStatus;

  /** Fecha esperada de entrega/cumplimiento (YYYY-MM-DD) */
  @Column({ name: 'expected_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  expectedDate?: string;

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

  /** Total final de la orden */
  @Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })
  @Field(() => Float)
  total: number;

  /** Notas internas o para el cliente */
  @Column({ type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  /** Renglones de la orden */
  @OneToMany(() => SalesOrderItem, (item) => item.order)
  @Field(() => [SalesOrderItem], { nullable: true })
  items?: Relation<SalesOrderItem>[];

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
