import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { CommissionRule } from './commission-rule.entity';

/**
 * Plan de comisiones de una tienda. Agrupa las reglas de cálculo de
 * comisiones que pueden asignarse a los empleados.
 */
@Entity({ name: 'commission_plans' })
@Index(['storeId', 'code'], { unique: true })
@ObjectType()
export class CommissionPlan {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del plan de comisiones. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda dueña del plan. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda dueña del plan de comisiones. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Nombre del plan de comisiones. */
  @Column({ name: 'name', type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  /** Código interno del plan (único por tienda). */
  @Column({ name: 'code', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  code?: string;

  /** Descripción del plan. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Indica si el plan está activo. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  /** Reglas de comisión que componen el plan. */
  @OneToMany(() => CommissionRule, (rule) => rule.commissionPlan)
  @Field(() => [CommissionRule], { nullable: true })
  rules?: Relation<CommissionRule>[];
}
