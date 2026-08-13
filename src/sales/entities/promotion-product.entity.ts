import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { Promotion } from './promotion.entity';

/**
 * Tabla de unión promoción ↔ variante de producto.
 * Restringe a qué variantes aplica una promoción (PK compuesta).
 */
@Entity({ name: 'promotion_products' })
@ObjectType()
export class PromotionProduct {
  @PrimaryColumn({ name: 'promotion_id', type: 'bigint' })
  @HideField()
  promotionId: number;

  @PrimaryColumn({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Promoción asociada */
  @ManyToOne(() => Promotion, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'promotion_id' })
  @Field(() => Promotion)
  promotion: Relation<Promotion>;

  /** Variante de producto incluida en la promoción */
  @ManyToOne(() => ProductVariant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;
}
