import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { ProductVariant } from './product-variant.entity';
import { Tax } from './tax.entity';

/**
 * Tabla de unión entre variantes de producto e impuestos.
 * PK compuesta (product_variant_id, tax_id).
 */
@Entity({ name: 'product_variant_taxes' })
@ObjectType()
export class ProductVariantTax {
  @PrimaryColumn({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  @PrimaryColumn({ name: 'tax_id', type: 'bigint' })
  @HideField()
  taxId: number;

  /** Variante de producto asociada. */
  @ManyToOne(() => ProductVariant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Impuesto aplicado a la variante. */
  @ManyToOne(() => Tax, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tax_id' })
  @Field(() => Tax)
  tax: Relation<Tax>;

  /** Fecha de creación. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
