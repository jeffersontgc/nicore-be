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

import { Plan } from './plan.entity';

/**
 * Límite de capacidad de un plan (tabla `plan_limits`).
 *
 * Se guarda en clave/valor (`max_branches`, `max_users`, `max_products`,
 * `max_monthly_documents`…) y no en columnas fijas, para que añadir un límite
 * nuevo no obligue a migrar el esquema.
 *
 * `limitValue` nulo significa **sin tope**, no cero.
 */
@Entity({ name: 'plan_limits' })
@Index('uq_plan_limits', ['planId', 'limitKey'], { unique: true })
@ObjectType()
export class PlanLimit {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'plan_id', type: 'bigint' })
  @HideField()
  planId: number;

  @ManyToOne(() => Plan, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'plan_id' })
  @Field(() => Plan)
  plan: Relation<Plan>;

  /** Clave del límite (ej. `max_products`). */
  @Column({ name: 'limit_key', type: 'varchar', length: 100 })
  @Field(() => String)
  limitKey: string;

  /** Valor del tope. Nulo = sin tope. */
  @Column({ name: 'limit_value', type: 'integer', nullable: true })
  @Field(() => Int, { nullable: true })
  limitValue?: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
