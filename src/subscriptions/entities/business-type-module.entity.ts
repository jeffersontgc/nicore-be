import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';

import { BusinessType } from '../../stores/entities/business-type.entity';
import { Module } from './module.entity';

/**
 * Plantilla de módulos sugerida por tipo de negocio (tabla
 * `business_type_modules`, PK compuesta).
 *
 * Es el "stack" que se precarga al dar de alta una tienda: una barbería no
 * necesita compras y una ferretería no necesita agenda. Solo se consulta
 * cuando la tienda **no** tiene ajuste propio en `store_modules`; en cuanto
 * alguien decide a mano sobre un módulo, la plantilla deja de opinar.
 */
@Entity({ name: 'business_type_modules' })
@ObjectType()
export class BusinessTypeModule {
  @PrimaryColumn({ name: 'business_type_id', type: 'bigint' })
  @HideField()
  businessTypeId: number;

  @PrimaryColumn({ name: 'module_id', type: 'bigint' })
  @HideField()
  moduleId: number;

  @ManyToOne(() => BusinessType, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'business_type_id' })
  @Field(() => BusinessType)
  businessType: Relation<BusinessType>;

  @ManyToOne(() => Module, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'module_id' })
  @Field(() => Module)
  module: Relation<Module>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
