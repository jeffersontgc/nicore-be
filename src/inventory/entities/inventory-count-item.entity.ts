import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { InventoryCount } from './inventory-count.entity';

/**
 * Ítem (línea) de un conteo físico de inventario. Registra la diferencia
 * entre la cantidad de sistema y la cantidad contada para una variante.
 */
@Entity({ name: 'inventory_count_items' })
@Index(['countId', 'productVariantId'], { unique: true })
@ObjectType()
export class InventoryCountItem {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK al conteo padre. */
  @Column({ name: 'count_id', type: 'bigint' })
  @HideField()
  countId: number;

  /** Conteo de inventario al que pertenece el ítem. */
  @ManyToOne(() => InventoryCount, (count) => count.items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'count_id' })
  @HideField()
  count: Relation<InventoryCount>;

  /** FK a la variante de producto contada. */
  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto contada. */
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
}
