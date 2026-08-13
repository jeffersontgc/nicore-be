import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
  type Relation,
} from 'typeorm';

import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { Module } from './module.entity';

/**
 * Ajuste fino de visibilidad de un módulo para una tienda concreta (tabla
 * `store_modules`, PK compuesta).
 *
 * Existir aquí es una decisión explícita del superadministrador y por eso pesa
 * más que la plantilla del tipo de negocio: `isEnabled = true` enciende un
 * módulo que la plantilla no traía, `false` apaga uno que sí traía. Lo que no
 * puede hacer es saltarse el techo del plan.
 *
 * No confundir con `store_settings`: aquello son preferencias que el dueño
 * cambia; esto es lo que se le vendió.
 */
@Entity({ name: 'store_modules' })
@ObjectType()
export class StoreModule {
  @PrimaryColumn({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  @PrimaryColumn({ name: 'module_id', type: 'bigint' })
  @HideField()
  moduleId: number;

  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @ManyToOne(() => Module, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'module_id' })
  @Field(() => Module)
  module: Relation<Module>;

  /** Decisión explícita sobre el módulo: encendido o apagado. */
  @Column({ name: 'is_enabled', type: 'boolean', default: true })
  @Field(() => Boolean)
  isEnabled: boolean;

  @Column({ name: 'updated_by', type: 'bigint', nullable: true })
  @HideField()
  updatedBy?: number;

  /** Superadministrador que hizo el último cambio. */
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
