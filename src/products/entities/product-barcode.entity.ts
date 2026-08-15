import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { ProductVariant } from './product-variant.entity';

/**
 * Código de barras de una variante (tabla `product_barcodes`).
 *
 * Una variante admite varios: el proveedor cambia el empaque y llega un código
 * nuevo mientras el viejo sigue en el estante, o se compra lo mismo a dos
 * distribuidores. Los dos tienen que escanear bien.
 *
 * Al revés no: un código apunta a una sola variante dentro de la tienda. Si
 * apuntara a dos, el escaneo sería ambiguo y no habría qué cobrar.
 */
@Entity({ name: 'product_barcodes' })
@ObjectType()
@Index(['storeId', 'barcode'], { unique: true })
export class ProductBarcode {
  /** Identificador numérico interno (nunca expuesto en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del código. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el código. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'product_variant_id', type: 'bigint' })
  @HideField()
  productVariantId: number;

  /** Variante que identifica este código. */
  @ManyToOne(() => ProductVariant, (variant) => variant.barcodes, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** El código tal como lo lee el lector. */
  @Column({ name: 'barcode', type: 'varchar', length: 100 })
  @Field(() => String)
  barcode: string;

  /**
   * Código principal de la variante: el que se muestra y el que se imprime.
   * Solo puede haber uno por variante (índice único parcial).
   */
  @Column({ name: 'is_primary', type: 'boolean', default: false })
  @Field(() => Boolean)
  isPrimary: boolean;

  /**
   * Nota de por qué existe este código —"empaque anterior", "proveedor X"—,
   * para saber cuál se puede dar de baja cuando el viejo deje de circular.
   */
  @Column({ name: 'label', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  label?: string;

  /** Fecha de creación. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  /** Fecha de última actualización. */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
