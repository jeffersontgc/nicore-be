import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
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
 * Marca de productos de una tienda.
 */
@Entity({ name: 'brands' })
@ObjectType()
@Index(['storeId', 'name'], { unique: true })
@Index(['storeId', 'code'], { unique: true })
export class Brand {
  /** Identificador numérico interno (nunca expuesto en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la marca. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la marca. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Nombre de la marca. */
  @Column({ name: 'name', type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  /** Código interno de la marca. */
  @Column({ name: 'code', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  code?: string;

  /** Descripción de la marca. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Indica si la marca está activa. */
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

  /** Fecha de borrado lógico. */
  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  @HideField()
  deletedAt?: Date;
}
