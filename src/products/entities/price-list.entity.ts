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

/**
 * Lista de precios de una tienda (por moneda, canal o segmento).
 */
@Entity({ name: 'price_lists' })
@ObjectType()
@Index(['storeId', 'code'], { unique: true })
export class PriceList {
  /** Identificador numérico interno (nunca expuesto en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la lista de precios. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la lista de precios. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Nombre de la lista de precios. */
  @Column({ name: 'name', type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  /** Código interno de la lista de precios. */
  @Column({ name: 'code', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  code?: string;

  /** Código de moneda ISO 4217 (ej. MXN, USD). */
  @Column({ name: 'currency_code', type: 'varchar', length: 3 })
  @Field(() => String)
  currencyCode: string;

  /** Indica si es la lista de precios por defecto de la tienda. */
  @Column({ name: 'is_default', type: 'boolean', default: false })
  @Field(() => Boolean)
  isDefault: boolean;

  /** Indica si la lista de precios está activa. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  /** Fecha de creación. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  /** Fecha de última actualización. */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
