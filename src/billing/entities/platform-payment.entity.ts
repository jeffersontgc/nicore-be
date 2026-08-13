import { ObjectType, Field, HideField, Float } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
  type Relation,
} from 'typeorm';

import { PlatformPaymentMethod } from '../../utils/enums';
import { User } from '../../users/entities/user.entity';
import { PlatformCharge } from './platform-charge.entity';

/**
 * Cada cobro que registra la gente en la calle contra un cargo de plataforma.
 *
 * Se admiten **pagos parciales**: en cobro presencial pasa constantemente que
 * el cliente abona una parte. Por eso el saldo vive en el cargo y aquí solo
 * se apunta lo que entró.
 *
 * `collected_by` es obligatorio y sin él no hay corte por cobrador, que es la
 * otra mitad del control: saber cuánto recaudó cada persona.
 *
 * La tabla solo tiene `created_at`: un cobro no se edita. Si se registró mal,
 * se corrige con otro movimiento, no reescribiendo el histórico.
 */
@Entity({ name: 'platform_payments' })
@Index(['collectedBy'])
@Index(['paidAt'])
@ObjectType()
export class PlatformPayment {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del pago. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'charge_id', type: 'bigint' })
  @HideField()
  chargeId: number;

  /**
   * Oculta en GraphQL: el pago siempre se consulta desde su cargo, y
   * exponerla crearía un ciclo cargo → pagos → cargo en el esquema.
   */
  @ManyToOne(() => PlatformCharge, (charge) => charge.payments, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'charge_id' })
  @HideField()
  charge?: Relation<PlatformCharge>;

  @Column({ type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  amount: number;

  @Column({ name: 'currency_code', type: 'varchar', length: 3, default: 'NIO' })
  @Field(() => String)
  currencyCode: string;

  /** Cómo se cobró. El cobro es presencial: no hay pasarela de pagos. */
  @Column({
    type: 'enum',
    enum: PlatformPaymentMethod,
    enumName: 'platform_payment_method',
    default: PlatformPaymentMethod.CASH,
  })
  @Field(() => PlatformPaymentMethod)
  method: PlatformPaymentMethod;

  /**
   * Cuándo se cobró de verdad, no cuándo se capturó. Se admite captura
   * posterior para cuando el cobrador no tiene señal en la calle.
   */
  @Column({ name: 'paid_at', type: 'timestamptz' })
  @Field(() => Date)
  paidAt: Date;

  /** Número del recibo físico que se le dejó al cliente. */
  @Column({
    name: 'receipt_number',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  receiptNumber?: string;

  @Column({ type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  @Column({ name: 'collected_by', type: 'bigint' })
  @HideField()
  collectedBy: number;

  /** El cobrador. Base del corte por persona. */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'collected_by' })
  @Field(() => User)
  collector: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
