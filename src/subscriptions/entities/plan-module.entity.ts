import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';

import { Module } from './module.entity';
import { Plan } from './plan.entity';

/**
 * Techo de módulos de un plan (tabla `plan_modules`, PK compuesta).
 *
 * Es el límite máximo: un módulo que no está aquí no se habilita nunca para
 * una tienda de este plan, aunque su tipo de negocio lo sugiera o alguien lo
 * encienda en `store_modules`. Lo contrario permitiría regalar módulos por
 * descuido de configuración.
 */
@Entity({ name: 'plan_modules' })
@ObjectType()
export class PlanModule {
  @PrimaryColumn({ name: 'plan_id', type: 'bigint' })
  @HideField()
  planId: number;

  @PrimaryColumn({ name: 'module_id', type: 'bigint' })
  @HideField()
  moduleId: number;

  @ManyToOne(() => Plan, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'plan_id' })
  @Field(() => Plan)
  plan: Relation<Plan>;

  @ManyToOne(() => Module, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'module_id' })
  @Field(() => Module)
  module: Relation<Module>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
