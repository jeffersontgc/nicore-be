import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Customer } from '../../customers/entities/customer.entity';
import { SalesOrder } from '../../sales/entities/sales-order.entity';
import { Sale } from '../../sales/entities/sale.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import {
  DeliveryPaymentStatus,
  DeliveryStatus,
  DeliveryType,
} from '../../utils/enums';
import { DeliveryAddress } from './delivery-address.entity';
import { DeliveryItem } from './delivery-item.entity';

/**
 * Entrega/envío de mercancía (tabla `deliveries`).
 * Registra el despacho de una venta u orden de venta: tipo (retiro, reparto
 * local o tercero), estado del ciclo de entrega, datos del destinatario,
 * geolocalización y marcas de tiempo de cada hito.
 * El número de entrega es único por sucursal.
 */
@Entity({ name: 'deliveries' })
@Index(['storeBranchId', 'deliveryNumber'], { unique: true })
@ObjectType()
export class Delivery {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la entrega. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria de la entrega. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal desde la que se despacha. */
  @ManyToOne(() => StoreBranch, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  @Column({ name: 'sale_id', type: 'bigint', nullable: true })
  @HideField()
  saleId?: number;

  /** Venta asociada a la entrega. */
  @ManyToOne(() => Sale, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sale_id' })
  @Field(() => Sale, { nullable: true })
  sale?: Relation<Sale>;

  @Column({ name: 'sales_order_id', type: 'bigint', nullable: true })
  @HideField()
  salesOrderId?: number;

  /** Orden de venta asociada a la entrega. */
  @ManyToOne(() => SalesOrder, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sales_order_id' })
  @Field(() => SalesOrder, { nullable: true })
  salesOrder?: Relation<SalesOrder>;

  @Column({ name: 'customer_id', type: 'bigint', nullable: true })
  @HideField()
  customerId?: number;

  /** Cliente destinatario de la entrega. */
  @ManyToOne(() => Customer, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'customer_id' })
  @Field(() => Customer, { nullable: true })
  customer?: Relation<Customer>;

  /** Número de entrega (único por sucursal). */
  @Column({ name: 'delivery_number', type: 'varchar', length: 50 })
  @Field(() => String)
  deliveryNumber: string;

  /** Tipo de entrega (retiro, reparto local o tercero). */
  @Column({
    name: 'type',
    type: 'enum',
    enum: DeliveryType,
    enumName: 'delivery_type',
    default: DeliveryType.LOCAL_DELIVERY,
  })
  @Field(() => DeliveryType)
  type: DeliveryType;

  /** Estado actual de la entrega. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: DeliveryStatus,
    enumName: 'delivery_status',
    default: DeliveryStatus.PENDING,
  })
  @Field(() => DeliveryStatus)
  status: DeliveryStatus;

  /** Estado de pago de la entrega. */
  @Column({
    name: 'payment_status',
    type: 'enum',
    enum: DeliveryPaymentStatus,
    enumName: 'delivery_payment_status',
    default: DeliveryPaymentStatus.UNPAID,
  })
  @Field(() => DeliveryPaymentStatus)
  paymentStatus: DeliveryPaymentStatus;

  /** Nombre del destinatario. */
  @Column({
    name: 'recipient_name',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  recipientName?: string;

  /** Teléfono del destinatario. */
  @Column({
    name: 'recipient_phone',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  recipientPhone?: string;

  /** Dirección de entrega. */
  @Column({ name: 'address', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  address?: string;

  /** Ciudad de entrega. */
  @Column({ name: 'city', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  city?: string;

  /** Estado/provincia de entrega. */
  @Column({ name: 'state', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  state?: string;

  /** País de entrega. */
  @Column({ name: 'country', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  country?: string;

  /** Latitud de la ubicación de entrega. */
  @Column({
    name: 'latitude',
    type: 'numeric',
    precision: 10,
    scale: 7,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  latitude?: number;

  /** Longitud de la ubicación de entrega. */
  @Column({
    name: 'longitude',
    type: 'numeric',
    precision: 10,
    scale: 7,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  longitude?: number;

  /** Notas de la entrega. */
  @Column({ name: 'delivery_notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  deliveryNotes?: string;

  /** Momento programado para la entrega. */
  @Column({ name: 'scheduled_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  scheduledAt?: Date;

  /** Momento en que la entrega quedó preparada. */
  @Column({ name: 'prepared_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  preparedAt?: Date;

  /** Momento en que la entrega salió a reparto. */
  @Column({ name: 'shipped_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  shippedAt?: Date;

  /** Momento en que la entrega fue realizada. */
  @Column({ name: 'delivered_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  deliveredAt?: Date;

  /** Momento en que la entrega falló. */
  @Column({ name: 'failed_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  failedAt?: Date;

  /** Momento en que la entrega fue cancelada. */
  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  cancelledAt?: Date;

  /** FK (no `_id`) al usuario que creó la entrega. */
  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  /** Usuario que creó la entrega. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User, { nullable: true })
  createdByUser?: Relation<User>;

  /** FK (no `_id`) al usuario que realizó la entrega. */
  @Column({ name: 'delivered_by', type: 'bigint', nullable: true })
  @HideField()
  deliveredBy?: number;

  /** Usuario que realizó la entrega. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'delivered_by' })
  @Field(() => User, { nullable: true })
  deliveredByUser?: Relation<User>;

  /** Artículos incluidos en la entrega. */
  @OneToMany(() => DeliveryItem, (item) => item.delivery)
  @Field(() => [DeliveryItem], { nullable: true })
  items?: Relation<DeliveryItem>[];

  /** Dirección estructurada de la entrega (1:1). */
  @OneToOne(() => DeliveryAddress, (address) => address.delivery)
  @Field(() => DeliveryAddress, { nullable: true })
  deliveryAddress?: Relation<DeliveryAddress>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
