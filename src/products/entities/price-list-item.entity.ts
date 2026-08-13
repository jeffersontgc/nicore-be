import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { PriceList } from './price-list.entity';
import { ProductVariant } from './product-variant.entity';

/**
 * Precio de una variante de producto dentro de una lista de precios,
 * con soporte de rangos de cantidad (precios por volumen).
 * Nota: la tabla no tiene columna uuid en el SQL, por lo que no expone
 * identificador público propio.
 */
@Entity({ name: 'price_list_items' })
@ObjectType()
@Index(['priceListId', 'productVariantId', 'minQuantity'], { unique: true })
export class PriceListItem {
  /** Identificador numérico interno (nunca expuesto en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'price_list_id', type: 'bigint' })
  @HideField()
  priceListId: number;

  /** Lista de precios a la que pertenece el ítem. */
  @ManyToOne(() => PriceList, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'price_list_id' })
  @Field(() => PriceList)
  priceList: Relation<PriceList>;

  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante de producto a la que aplica el precio. */
  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Precio de la variante en esta lista. */
  @Column({ name: 'price', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  price: number;

  /** Cantidad mínima para aplicar el precio. */
  @Column({
    name: 'min_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  minQuantity?: number;

  /** Cantidad máxima para aplicar el precio. */
  @Column({
    name: 'max_quantity',
    type: 'numeric',
    precision: 15,
    scale: 3,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  maxQuantity?: number;

  /** Fecha de creación. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
