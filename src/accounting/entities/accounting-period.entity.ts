import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { AccountingPeriodStatus } from '../../utils/enums';

/**
 * Período contable de una tienda (tabla `accounting_periods`).
 * Define el rango de fechas en el que se registran asientos contables
 * y controla su estado de apertura/cierre.
 */
@Entity({ name: 'accounting_periods' })
@Index(['storeId', 'startDate', 'endDate'], { unique: true })
@ObjectType()
export class AccountingPeriod {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del período contable. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda dueña del período. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el período contable. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Nombre del período (ej. "Enero 2026"). */
  @Column({ name: 'name', type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  /** Fecha de inicio del período. */
  @Column({ name: 'start_date', type: 'date' })
  @Field(() => String)
  startDate: string;

  /** Fecha de fin del período. */
  @Column({ name: 'end_date', type: 'date' })
  @Field(() => String)
  endDate: string;

  /** Estado del período contable. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: AccountingPeriodStatus,
    enumName: 'accounting_period_status',
    default: AccountingPeriodStatus.OPEN,
  })
  @Field(() => AccountingPeriodStatus)
  status: AccountingPeriodStatus;

  /** Fecha y hora de cierre del período. */
  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  closedAt?: Date;

  /** FK al usuario que cerró el período. */
  @Column({ name: 'closed_by', type: 'bigint', nullable: true })
  @HideField()
  closedBy?: number;

  /** Usuario que cerró el período. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'closed_by' })
  @Field(() => User, { nullable: true })
  closedByUser?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
