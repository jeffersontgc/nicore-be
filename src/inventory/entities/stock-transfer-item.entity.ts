import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { StockTransfer } from './stock-transfer.entity';

/**
 * Ítem (línea) de un traslado de stock. Controla las cantidades solicitadas,
 * enviadas y recibidas de una variante de producto.
 */
@Entity({ name: 'stock_transfer_items' })
@ObjectType()
export class StockTransferItem {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK al traslado padre. */
  @Column({ name: 'transfer_id', type: 'bigint' })
  @HideField()
  transferId: number;

  /** Traslado de stock al que pertenece el ítem. */
  @ManyToOne(() => StockTransfer, (transfer) => transfer.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'transfer_id' })
  @HideField()
  transfer: Relation<StockTransfer>;

  /** FK a la variante de producto trasladada. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto trasladada. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Cantidad solicitada. */
  @Column({
    name: 'requested_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
  })
  @Field(() => Float)
  requestedQuantity: number;

  /** Cantidad enviada. */
  @Column({
    name: 'shipped_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 0,
  })
  @Field(() => Float)
  shippedQuantity: number;

  /** Cantidad recibida. */
  @Column({
    name: 'received_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    default: 0,
  })
  @Field(() => Float)
  receivedQuantity: number;

  /** Costo unitario aplicado. */
  @Column({
    name: 'unit_cost',
    type: 'numeric',
    precision: 15,
    scale: 4,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  unitCost?: number;
}
