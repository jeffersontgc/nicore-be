import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { CashSessionStatus } from '../../utils/enums';
import { User } from '../../users/entities/user.entity';
import { CashRegister } from './cash-register.entity';

/**
 * Sesión de caja registradora (tabla `cash_register_sessions`).
 * Representa un turno de caja: apertura, montos esperados/contados y cierre.
 */
@Entity({ name: 'cash_register_sessions' })
@ObjectType()
export class CashRegisterSession {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la sesión. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'cash_register_id', type: 'bigint' })
  @HideField()
  cashRegisterId: number;

  /** Caja registradora de la sesión. */
  @ManyToOne(() => CashRegister, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'cash_register_id' })
  @Field(() => CashRegister)
  cashRegister: Relation<CashRegister>;

  @Column({ name: 'opened_by', type: 'bigint' })
  @HideField()
  openedBy: number;

  /** Usuario que abrió la sesión. */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'opened_by' })
  @Field(() => User)
  openedByUser: Relation<User>;

  @Column({ name: 'closed_by', type: 'bigint', nullable: true })
  @HideField()
  closedBy?: number;

  /** Usuario que cerró la sesión. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'closed_by' })
  @Field(() => User, { nullable: true })
  closedByUser?: Relation<User>;

  /** Estado de la sesión de caja. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: CashSessionStatus,
    enumName: 'cash_session_status',
    default: CashSessionStatus.OPEN,
  })
  @Field(() => CashSessionStatus)
  status: CashSessionStatus;

  /** Monto de apertura de la caja. */
  @Column({
    name: 'opening_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  openingAmount: number;

  /** Monto esperado al cierre. */
  @Column({
    name: 'expected_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  expectedAmount?: number;

  /** Monto contado al cierre. */
  @Column({
    name: 'counted_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  countedAmount?: number;

  /** Diferencia entre lo esperado y lo contado. */
  @Column({
    name: 'difference_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  differenceAmount?: number;

  /** Fecha y hora de apertura de la sesión. */
  @Column({
    name: 'opened_at',
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  @Field(() => Date)
  openedAt: Date;

  /** Fecha y hora de cierre de la sesión. */
  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  closedAt?: Date;

  /** Notas registradas al cierre. */
  @Column({ name: 'closing_notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  closingNotes?: string;
}
