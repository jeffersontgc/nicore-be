import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';

/**
 * Categoría de servicios de una tienda (tabla `service_categories`).
 * Agrupa los servicios ofrecidos; el nombre y el código son únicos por tienda.
 */
@Entity({ name: 'service_categories' })
@Index(['storeId', 'name'], { unique: true })
@Index(['storeId', 'code'], { unique: true })
@ObjectType()
export class ServiceCategory {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la categoría de servicio. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria de la categoría. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Nombre de la categoría (único por tienda). */
  @Column({ name: 'name', type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  /** Código de la categoría (único por tienda). */
  @Column({ name: 'code', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  code?: string;

  /** Descripción de la categoría. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Indica si la categoría está activa. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;
}
