import { ObjectType, Field, HideField, Float } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
  type Relation,
} from 'typeorm';
import { ExchangeRateSource } from '../../utils/enums';
import { Currency } from './currency.entity';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';

/**
 * Tasa de cambio entre dos monedas para una fecha concreta.
 *
 * `storeId` nulo significa tasa global: la publicada por el banco central,
 * común a todos los negocios del país. Con valor, es la tasa propia de un
 * negocio, que suele diferir de la oficial en la venta al público.
 *
 * La unicidad se garantiza con dos índices parciales (ver la migración), no
 * con un índice único normal: en Postgres NULL nunca es igual a NULL, así que
 * un único índice sobre `store_id` permitiría duplicar todas las tasas
 * globales sin que la base lo impidiera.
 */
@Entity({ name: 'exchange_rates' })
@Index(['fromCurrencyCode', 'toCurrencyCode', 'rateDate'])
@ObjectType()
export class ExchangeRate {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint', nullable: true })
  @HideField()
  storeId?: number;

  /** Nulo cuando la tasa es global (oficial del país). */
  @ManyToOne(() => Store, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store, { nullable: true })
  store?: Relation<Store>;

  @Column({ name: 'from_currency_code', type: 'varchar', length: 3 })
  @Field(() => String)
  fromCurrencyCode: string;

  @ManyToOne(() => Currency, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'from_currency_code', referencedColumnName: 'code' })
  @Field(() => Currency)
  fromCurrency: Relation<Currency>;

  @Column({ name: 'to_currency_code', type: 'varchar', length: 3 })
  @Field(() => String)
  toCurrencyCode: string;

  @ManyToOne(() => Currency, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'to_currency_code', referencedColumnName: 'code' })
  @Field(() => Currency)
  toCurrency: Relation<Currency>;

  /** Cuántas unidades de `toCurrency` equivale una de `fromCurrency`. */
  @Column({ type: 'numeric', precision: 18, scale: 6 })
  @Field(() => Float)
  rate: number;

  @Column({ name: 'rate_date', type: 'date' })
  @Field(() => String)
  rateDate: string;

  @Column({
    type: 'enum',
    enum: ExchangeRateSource,
    enumName: 'exchange_rate_source',
    default: ExchangeRateSource.OFFICIAL,
  })
  @Field(() => ExchangeRateSource)
  source: ExchangeRateSource;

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

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
