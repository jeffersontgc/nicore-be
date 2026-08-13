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
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';

/**
 * Unidad de medida de una tienda (pieza, kilogramo, litro, etc.).
 */
@Entity({ name: 'units' })
@ObjectType()
@Index(['storeId', 'code'], { unique: true })
export class Unit {
  /** Identificador numérico interno (nunca expuesto en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la unidad. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la unidad. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Código de la unidad. */
  @Column({ name: 'code', type: 'varchar', length: 50 })
  @Field(() => String)
  code: string;

  /** Nombre de la unidad. */
  @Column({ name: 'name', type: 'varchar', length: 100 })
  @Field(() => String)
  name: string;

  /** Abreviatura de la unidad. */
  @Column({ name: 'abbreviation', type: 'varchar', length: 20, nullable: true })
  @Field(() => String, { nullable: true })
  abbreviation?: string;

  /** Indica si la unidad admite cantidades decimales. */
  @Column({ name: 'decimal_allowed', type: 'boolean', default: false })
  @Field(() => Boolean)
  decimalAllowed: boolean;

  /** Indica si la unidad está activa. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  /** Fecha de creación. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
