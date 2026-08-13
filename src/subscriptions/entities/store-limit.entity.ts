import { Field, HideField, Int, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';

import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';

/**
 * Ajuste fino de capacidad para una tienda concreta (tabla `store_limits`).
 *
 * Permite subirle el tope de productos a un cliente sin inventarle un plan,
 * que es exactamente lo que pasa vendiendo en persona. Si existe una fila para
 * la clave, su valor sustituye al del plan **aunque sea nulo**: guardar nulo
 * aquí es la manera de quitarle el tope a una sola tienda.
 */
@Entity({ name: 'store_limits' })
@Index('uq_store_limits', ['storeId', 'limitKey'], { unique: true })
@ObjectType()
export class StoreLimit {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Clave del límite (ej. `max_products`). */
  @Column({ name: 'limit_key', type: 'varchar', length: 100 })
  @Field(() => String)
  limitKey: string;

  /** Valor del tope para esta tienda. Nulo = sin tope. */
  @Column({ name: 'limit_value', type: 'integer', nullable: true })
  @Field(() => Int, { nullable: true })
  limitValue?: number;

  @Column({ name: 'updated_by', type: 'bigint', nullable: true })
  @HideField()
  updatedBy?: number;

  /** Superadministrador que concedió o cambió el tope. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'updated_by' })
  @HideField()
  updatedByUser?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
