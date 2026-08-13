import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { SalesOrderItem } from '../../sales/entities/sales-order-item.entity';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { User } from '../../users/entities/user.entity';
import { InventoryReservationStatus } from '../../utils/enums';

/**
 * Reserva de inventario. Aparta existencias de una variante en una sucursal
 * (normalmente por un ítem de pedido de venta) hasta consumirlas o liberarlas.
 */
@Entity({ name: 'inventory_reservations' })
@ObjectType()
export class InventoryReservation {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la reserva. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria de la reserva. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal donde se reserva la existencia. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde se reserva la existencia. */
  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** FK a la variante de producto reservada. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto reservada. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** FK al ítem de pedido de venta que origina la reserva. */
  @Column({ name: 'sales_order_item_id', type: 'bigint', nullable: true })
  @HideField()
  salesOrderItemId?: number;

  /** Ítem de pedido de venta que origina la reserva. */
  @ManyToOne(() => SalesOrderItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sales_order_item_id' })
  @Field(() => SalesOrderItem, { nullable: true })
  salesOrderItem?: Relation<SalesOrderItem>;

  /** Cantidad reservada. */
  @Column({ name: 'quantity', type: 'numeric', precision: 15, scale: 3 })
  @Field(() => Float)
  quantity: number;

  /** Estado de la reserva. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: InventoryReservationStatus,
    enumName: 'inventory_reservation_status',
    default: InventoryReservationStatus.RESERVED,
  })
  @Field(() => InventoryReservationStatus)
  status: InventoryReservationStatus;

  /** Fecha/hora de expiración de la reserva. */
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  expiresAt?: Date;

  /** FK al usuario que creó la reserva. */
  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  /** Usuario que creó la reserva. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User, { nullable: true })
  createdByUser?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
