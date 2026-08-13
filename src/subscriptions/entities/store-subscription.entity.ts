import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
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
import { SubscriptionStatus } from '../../utils/enums';
import { Plan } from './plan.entity';

/**
 * Suscripción de una tienda (tabla `store_subscriptions`): una por tienda.
 *
 * Responde a la capa de **vigencia**: si la tienda puede operar hoy. `OVERDUE`
 * es informativo —la tienda sigue trabajando y aparece en la lista de mora—;
 * solo `SUSPENDED` bloquea, y lo pone a mano el superadministrador.
 *
 * `soldBy` y `collectorId` son usuarios de plataforma (`role_scope = SYSTEM`):
 * quien colocó la venta y quien pasa a cobrar. No pertenecen a la tienda.
 */
@Entity({ name: 'store_subscriptions' })
@Index(['status'])
@ObjectType()
export class StoreSubscription {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la suscripción. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** Una sola suscripción por tienda: la columna es única en la base. */
  @Column({ name: 'store_id', type: 'bigint', unique: true })
  @HideField()
  storeId: number;

  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'plan_id', type: 'bigint' })
  @HideField()
  planId: number;

  @ManyToOne(() => Plan, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'plan_id' })
  @Field(() => Plan)
  plan: Relation<Plan>;

  @Column({
    name: 'status',
    type: 'enum',
    enum: SubscriptionStatus,
    enumName: 'subscription_status',
    default: SubscriptionStatus.TRIAL,
  })
  @Field(() => SubscriptionStatus)
  status: SubscriptionStatus;

  /** Fin del período de prueba. */
  @Column({ name: 'trial_ends_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  trialEndsAt?: Date;

  /** Inicio del período que cubre el último cargo emitido. */
  @Column({ name: 'current_period_start', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  currentPeriodStart?: string;

  /** Fin del período que cubre el último cargo emitido. */
  @Column({ name: 'current_period_end', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  currentPeriodEnd?: string;

  /** Precio pactado en la venta. Nulo = se cobra el precio de lista del plan. */
  @Column({
    name: 'agreed_price',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  agreedPrice?: number;

  /** Moneda del precio pactado (ISO 4217). */
  @Column({ name: 'currency_code', type: 'varchar', length: 3, default: 'NIO' })
  @Field(() => String)
  currencyCode: string;

  @Column({ name: 'suspended_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  suspendedAt?: Date;

  @Column({ name: 'suspended_by', type: 'bigint', nullable: true })
  @HideField()
  suspendedBy?: number;

  /** Superadministrador que ejecutó la suspensión. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'suspended_by' })
  @HideField()
  suspendedByUser?: Relation<User>;

  /** Motivo de la suspensión, tal como lo ve el dueño al iniciar sesión. */
  @Column({ name: 'suspension_reason', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  suspensionReason?: string;

  @Column({ name: 'sold_by', type: 'bigint', nullable: true })
  @HideField()
  soldBy?: number;

  /** Vendedor que colocó la suscripción. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sold_by' })
  @HideField()
  soldByUser?: Relation<User>;

  @Column({ name: 'collector_id', type: 'bigint', nullable: true })
  @HideField()
  collectorId?: number;

  /** Cobrador asignado a la ruta de esta tienda. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'collector_id' })
  @HideField()
  collector?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
