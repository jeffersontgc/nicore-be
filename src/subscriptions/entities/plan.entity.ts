import { Field, Float, HideField, Int, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Plan comercial contratable (tabla `plans`): `TRIAL`, `BASIC`, `FULL`.
 *
 * El plan decide **cuánto** puede crecer la tienda (sus límites) y cuál es el
 * techo de módulos que puede llegar a ver; **qué** ve dentro de ese techo lo
 * decide el tipo de negocio y el ajuste por tienda.
 *
 * `referencePrice` es solo referencia: la venta es presencial y el vendedor
 * puede pactar otro precio, que se guarda en la suscripción y en el cargo.
 */
@Entity({ name: 'plans' })
@ObjectType()
export class Plan {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del plan. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** Código único del plan (ej. `BASIC`). */
  @Column({ name: 'code', type: 'varchar', length: 50, unique: true })
  @Field(() => String)
  code: string;

  /** Nombre comercial del plan. */
  @Column({ name: 'name', type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  /** Descripción de lo que incluye el plan. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Precio de lista. Lo pactado en la venta manda sobre este valor. */
  @Column({
    name: 'reference_price',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  referencePrice: number;

  /** Moneda del precio de referencia (ISO 4217). */
  @Column({ name: 'currency_code', type: 'varchar', length: 3, default: 'NIO' })
  @Field(() => String)
  currencyCode: string;

  /** Días de prueba que otorga el plan al contratarse. */
  @Column({ name: 'trial_days', type: 'integer', default: 0 })
  @Field(() => Int)
  trialDays: number;

  /** Orden de presentación en el comparativo de planes. */
  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  @Field(() => Int)
  sortOrder: number;

  /** Indica si el plan se puede seguir vendiendo. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
