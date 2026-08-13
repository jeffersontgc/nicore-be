import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { Category } from '../../products/entities/category.entity';
import { Promotion } from './promotion.entity';

/**
 * Tabla de unión promoción ↔ categoría de productos.
 * Restringe a qué categorías aplica una promoción (PK compuesta).
 */
@Entity({ name: 'promotion_categories' })
@ObjectType()
export class PromotionCategory {
  @PrimaryColumn({ name: 'promotion_id', type: 'bigint' })
  @HideField()
  promotionId: number;

  @PrimaryColumn({ name: 'category_id', type: 'bigint' })
  @HideField()
  categoryId: number;

  /** Promoción asociada */
  @ManyToOne(() => Promotion, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'promotion_id' })
  @Field(() => Promotion)
  promotion: Relation<Promotion>;

  /** Categoría incluida en la promoción */
  @ManyToOne(() => Category, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'category_id' })
  @Field(() => Category)
  category: Relation<Category>;
}
