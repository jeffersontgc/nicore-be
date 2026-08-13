import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { JournalEntryStatus } from '../../utils/enums';
import { AccountingJournal } from './accounting-journal.entity';
import { AccountingPeriod } from './accounting-period.entity';
import { JournalEntryLine } from './journal-entry-line.entity';

/**
 * Asiento contable (tabla `journal_entries`).
 * Cabecera de un asiento de partida doble; sus líneas viven en
 * `journal_entry_lines`. Puede referenciar el asiento que lo reversa.
 */
@Entity({ name: 'journal_entries' })
@Index(['storeId', 'entryNumber'], { unique: true })
@ObjectType()
export class JournalEntry {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del asiento contable. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda dueña del asiento. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el asiento contable. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK al período contable del asiento. */
  @Column({ name: 'accounting_period_id', type: 'bigint' })
  @HideField()
  accountingPeriodId: number;

  /** Período contable en el que se registra el asiento. */
  @ManyToOne(() => AccountingPeriod, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'accounting_period_id' })
  @Field(() => AccountingPeriod)
  accountingPeriod: Relation<AccountingPeriod>;

  /** FK al diario contable del asiento. */
  @Column({ name: 'journal_id', type: 'bigint' })
  @HideField()
  journalId: number;

  /** Diario contable al que pertenece el asiento. */
  @ManyToOne(() => AccountingJournal, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'journal_id' })
  @Field(() => AccountingJournal)
  journal: Relation<AccountingJournal>;

  /** Número de asiento (único por tienda). */
  @Column({ name: 'entry_number', type: 'varchar', length: 50 })
  @Field(() => String)
  entryNumber: string;

  /** Fecha contable del asiento. */
  @Column({ name: 'entry_date', type: 'date' })
  @Field(() => String)
  entryDate: string;

  /** Descripción del asiento. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Estado del asiento contable. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: JournalEntryStatus,
    enumName: 'journal_entry_status',
    default: JournalEntryStatus.DRAFT,
  })
  @Field(() => JournalEntryStatus)
  status: JournalEntryStatus;

  /** Tipo de documento origen (ej. SALE, PURCHASE). */
  @Column({ name: 'source_type', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  sourceType?: string;

  /** Identificador del documento origen. */
  @Column({ name: 'source_id', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  sourceId?: string;

  /** FK al usuario que contabilizó el asiento. */
  @Column({ name: 'posted_by', type: 'bigint', nullable: true })
  @HideField()
  postedBy?: number;

  /** Usuario que contabilizó el asiento. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'posted_by' })
  @Field(() => User, { nullable: true })
  postedByUser?: Relation<User>;

  /** Fecha y hora de contabilización. */
  @Column({ name: 'posted_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  postedAt?: Date;

  /** FK al asiento que reversa a este asiento. */
  @Column({ name: 'reversed_entry_id', type: 'bigint', nullable: true })
  @HideField()
  reversedEntryId?: number;

  /** Asiento de reversión asociado. */
  @ManyToOne(() => JournalEntry, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'reversed_entry_id' })
  @Field(() => JournalEntry, { nullable: true })
  reversedEntry?: Relation<JournalEntry>;

  /** FK al usuario que creó el asiento. */
  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que creó el asiento. */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  createdByUser: Relation<User>;

  /** Líneas (débitos/créditos) del asiento. */
  @OneToMany(() => JournalEntryLine, (line) => line.journalEntry)
  @Field(() => [JournalEntryLine], { nullable: true })
  lines?: Relation<JournalEntryLine>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
