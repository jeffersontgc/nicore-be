import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { PriceHistoryChangeType } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { PriceList } from './price-list.entity';
import { ProductVariant } from './product-variant.entity';

/**
 * Historial de cambios de precio de venta de una variante de producto.
 */
@Entity({ name: 'product_price_history' })
@ObjectType()
export class ProductPriceHistory {
  /** Identificador numérico interno (nunca expuesto en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del registro. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el registro. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto cuyo precio cambió. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  @Column({ name: 'price_list_id', type: 'bigint', nullable: true })
  @HideField()
  priceListId?: number;

  /** Lista de precios afectada (null = precio base). */
  @ManyToOne(() => PriceList, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'price_list_id' })
  @Field(() => PriceList, { nullable: true })
  priceList?: Relation<PriceList>;

  /** Precio anterior. */
  @Column({
    name: 'old_price',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  oldPrice?: number;

  /** Precio nuevo. */
  @Column({ name: 'new_price', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  newPrice: number;

  /** Código de moneda ISO 4217. */
  @Column({ name: 'currency_code', type: 'varchar', length: 3 })
  @Field(() => String)
  currencyCode: string;

  /** Tipo de cambio de precio. */
  @Column({
    name: 'change_type',
    type: 'enum',
    enum: PriceHistoryChangeType,
    enumName: 'price_history_change_type',
    default: PriceHistoryChangeType.UPDATE,
  })
  @Field(() => PriceHistoryChangeType)
  changeType: PriceHistoryChangeType;

  /** Motivo del cambio. */
  @Column({ name: 'reason', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reason?: string;

  /** Fecha desde la que el nuevo precio es efectivo. */
  @Column({ name: 'effective_from', type: 'timestamptz' })
  @Field(() => Date)
  effectiveFrom: Date;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  /** Usuario que registró el cambio. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User, { nullable: true })
  createdByUser?: Relation<User>;

  /** Fecha de creación. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
