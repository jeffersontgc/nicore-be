import { Field, HideField, Int, ObjectType } from '@nestjs/graphql';
import { GraphQLJSON } from 'graphql-scalars';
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
import { User } from '../../users/entities/user.entity';

/**
 * Clave de idempotencia (tabla `idempotency_keys`). Permite deduplicar
 * operaciones repetidas guardando el hash de la clave, el hash de la petición
 * y la respuesta cacheada; el hash de la clave es único por tienda.
 */
@Entity({ name: 'idempotency_keys' })
@Index(['storeId', 'keyHash'], { unique: true })
@ObjectType()
export class IdempotencyKey {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la clave de idempotencia. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda asociada a la operación. */
  @Column({ name: 'store_id', type: 'bigint', nullable: true })
  @HideField()
  storeId?: number;

  /** Tienda asociada a la operación. */
  @ManyToOne(() => Store, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store, { nullable: true })
  store?: Relation<Store>;

  /** FK al usuario que ejecutó la operación. */
  @Column({ name: 'user_id', type: 'bigint', nullable: true })
  @HideField()
  userId?: number;

  /** Usuario que ejecutó la operación. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_id' })
  @Field(() => User, { nullable: true })
  user?: Relation<User>;

  /** Hash de la clave de idempotencia (único por tienda). */
  @Column({ name: 'key_hash', type: 'varchar', length: 255 })
  @Field(() => String)
  keyHash: string;

  /** Operación a la que aplica la clave. */
  @Column({ name: 'operation', type: 'varchar', length: 150 })
  @Field(() => String)
  operation: string;

  /** Hash del cuerpo de la petición original. */
  @Column({
    name: 'request_hash',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  requestHash?: string;

  /** Código de estado HTTP de la respuesta cacheada. */
  @Column({ name: 'response_status', type: 'int', nullable: true })
  @Field(() => Int, { nullable: true })
  responseStatus?: number;

  /** Cuerpo de la respuesta cacheada (JSON libre). */
  @Column({ name: 'response_body', type: 'jsonb', nullable: true })
  @Field(() => GraphQLJSON, { nullable: true })
  responseBody?: Record<string, unknown>;

  /** Fecha de expiración de la clave. */
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  expiresAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
