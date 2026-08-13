import { ObjectType, Field, HideField, Float } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
  type Relation,
} from 'typeorm';

import { ChargeStatus } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { StoreSubscription } from '../../subscriptions/entities/store-subscription.entity';
import { PlatformPayment } from './platform-payment.entity';

/**
 * Lo que una tienda debe a la plataforma por un período de suscripción.
 *
 * No confundir con las ventas del negocio: esto es la deuda del cliente de
 * Nicore con Nicore, no la de sus propios clientes con él. Son tablas
 * distintas a propósito.
 *
 * El `amount` puede diferir del precio de lista del plan: la venta es
 * presencial y el vendedor pacta el precio, que es el que manda.
 *
 * `paid_amount` es un acumulado desnormalizado de `platform_payments`. Se
 * mantiene aquí porque la lista de mora —la consulta que justifica todo el
 * módulo— tendría que sumar los pagos de cada cargo en cada carga si no.
 * Solo debe escribirse dentro de la transacción que registra un pago.
 */
@Entity({ name: 'platform_charges' })
@Index(['storeId'])
@Index(['status'])
@Index(['dueDate'])
@ObjectType()
export class PlatformCharge {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del cargo. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'subscription_id', type: 'bigint' })
  @HideField()
  subscriptionId: number;

  @ManyToOne(() => StoreSubscription, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_id' })
  @Field(() => StoreSubscription)
  subscription: Relation<StoreSubscription>;

  /** Inicio del período que cubre el cargo. */
  @Column({ name: 'period_start', type: 'date' })
  @Field(() => String)
  periodStart: string;

  /** Fin del período que cubre el cargo. */
  @Column({ name: 'period_end', type: 'date' })
  @Field(() => String)
  periodEnd: string;

  /** Monto pactado del período. Puede diferir del precio de lista del plan. */
  @Column({ type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  amount: number;

  /** Acumulado de los pagos registrados contra este cargo. */
  @Column({
    name: 'paid_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  paidAmount: number;

  @Column({ name: 'currency_code', type: 'varchar', length: 3, default: 'NIO' })
  @Field(() => String)
  currencyCode: string;

  /** Fecha límite de pago. Pasada esta fecha el cargo entra en mora. */
  @Column({ name: 'due_date', type: 'date' })
  @Field(() => String)
  dueDate: string;

  @Column({
    type: 'enum',
    enum: ChargeStatus,
    enumName: 'charge_status',
    default: ChargeStatus.PENDING,
  })
  @Field(() => ChargeStatus)
  status: ChargeStatus;

  @Column({ type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  @HideField()
  createdByUser?: Relation<User>;

  /** Cuándo se emitió el cargo. Lo lleva la columna, no el ORM. */
  @Column({ name: 'issued_at', type: 'timestamptz' })
  @Field(() => Date)
  issuedAt: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;

  // ─── Relaciones inversas ────────────────────────────────────────────────────

  /**
   * Expuesta a propósito: el estado de cuenta existe para cuando el cliente
   * discute si pagó, y sin los pagos no hay nada que enseñarle.
   */
  @OneToMany(() => PlatformPayment, (payment) => payment.charge)
  @Field(() => [PlatformPayment], { nullable: true })
  payments?: Relation<PlatformPayment[]>;
}
