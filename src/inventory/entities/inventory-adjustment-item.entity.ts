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
import { InventoryAdjustment } from './inventory-adjustment.entity';

/**
 * Ítem (línea) de un ajuste de inventario. Registra la diferencia entre la
 * cantidad de sistema y la cantidad contada para una variante de producto.
 */
@Entity({ name: 'inventory_adjustment_items' })
@ObjectType()
export class InventoryAdjustmentItem {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK al ajuste padre. */
  @Column({ name: 'adjustment_id', type: 'bigint' })
  @HideField()
  adjustmentId: number;

  /** Ajuste de inventario al que pertenece el ítem. */
  @ManyToOne(() => InventoryAdjustment, (adjustment) => adjustment.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'adjustment_id' })
  @HideField()
  adjustment: Relation<InventoryAdjustment>;

  /** FK a la variante de producto ajustada. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto ajustada. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Cantidad según sistema. */
  @Column({ name: 'system_quantity', type: 'numeric', precision: 15, scale: 3 })
  @Field(() => Float)
  systemQuantity: number;

  /** Cantidad contada físicamente. */
  @Column({
    name: 'counted_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
  })
  @Field(() => Float)
  countedQuantity: number;

  /** Diferencia entre lo contado y el sistema. */
  @Column({
    name: 'difference_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
  })
  @Field(() => Float)
  differenceQuantity: number;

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

  /** Motivo específico de la línea. */
  @Column({ name: 'reason', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reason?: string;
}
