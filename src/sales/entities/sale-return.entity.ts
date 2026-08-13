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
import { ReturnStatus } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Customer } from '../../customers/entities/customer.entity';
import { User } from '../../users/entities/user.entity';
import { Sale } from './sale.entity';
import { SaleReturnItem } from './sale-return-item.entity';

/**
 * Devolución de venta.
 * Documento que revierte total o parcialmente una venta con sus montos.
 */
@Entity({ name: 'sale_returns' })
@ObjectType()
@Index(['storeBranchId', 'returnNumber'], { unique: true })
export class SaleReturn {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la devolución */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda donde se registró la devolución */
  @ManyToOne(() => Store, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde se registró la devolución */
  @ManyToOne(() => StoreBranch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  @Column({ name: 'sale_id', type: 'bigint' })
  @HideField()
  saleId: number;

  /** Venta original que se devuelve */
  @ManyToOne(() => Sale, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'sale_id' })
  @Field(() => Sale)
  sale: Relation<Sale>;

  @Column({ name: 'customer_id', type: 'bigint', nullable: true })
  @HideField()
  customerId?: number;

  /** Cliente que devuelve (opcional) */
  @ManyToOne(() => Customer, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'customer_id' })
  @Field(() => Customer, { nullable: true })
  customer?: Relation<Customer>;

  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que registró la devolución */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  createdByUser: Relation<User>;

  /** Número correlativo de la devolución (único por sucursal) */
  @Column({ name: 'return_number', type: 'varchar', length: 50 })
  @Field(() => String)
  returnNumber: string;

  /** Estado de la devolución */
  @Column({
    name: 'status',
    type: 'enum',
    enum: ReturnStatus,
    enumName: 'return_status',
    default: ReturnStatus.COMPLETED,
  })
  @Field(() => ReturnStatus)
  status: ReturnStatus;

  /** Subtotal devuelto antes de descuentos e impuestos */
  @Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })
  @Field(() => Float)
  subtotal: number;

  /** Total de descuentos revertidos */
  @Column({
    name: 'discount_total',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  discountTotal: number;

  /** Total de impuestos revertidos */
  @Column({
    name: 'tax_total',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  taxTotal: number;

  /** Total devuelto */
  @Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })
  @Field(() => Float)
  total: number;

  /** Motivo de la devolución */
  @Column({ type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  reason?: string;

  /** Renglones de la devolución */
  @OneToMany(() => SaleReturnItem, (item) => item.saleReturn)
  @Field(() => [SaleReturnItem], { nullable: true })
  items?: Relation<SaleReturnItem>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
