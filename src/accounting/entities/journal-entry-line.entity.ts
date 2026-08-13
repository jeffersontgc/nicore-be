import { Field, Float, HideField, Int, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Customer } from '../../customers/entities/customer.entity';
import { Employee } from '../../employees/entities/employee.entity';
import { Supplier } from '../../suppliers/entities/supplier.entity';
import { Account } from './account.entity';
import { JournalEntry } from './journal-entry.entity';

/**
 * Línea de un asiento contable (tabla `journal_entry_lines`).
 * Cada línea registra un débito o crédito contra una cuenta, con
 * dimensiones opcionales de cliente, proveedor o empleado.
 */
@Entity({ name: 'journal_entry_lines' })
@ObjectType()
export class JournalEntryLine {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK al asiento contable al que pertenece la línea. */
  @Column({ name: 'journal_entry_id', type: 'bigint' })
  @HideField()
  journalEntryId: number;

  /** Asiento contable al que pertenece la línea (no expuesto). */
  @ManyToOne(() => JournalEntry, (entry) => entry.lines, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'journal_entry_id' })
  @HideField()
  journalEntry: Relation<JournalEntry>;

  /** FK a la cuenta contable afectada. */
  @Column({ name: 'account_id', type: 'bigint' })
  @HideField()
  accountId: number;

  /** Cuenta contable afectada por la línea. */
  @ManyToOne(() => Account, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'account_id' })
  @Field(() => Account)
  account: Relation<Account>;

  /** Número de línea dentro del asiento. */
  @Column({ name: 'line_number', type: 'integer' })
  @Field(() => Int)
  lineNumber: number;

  /** Descripción de la línea. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Monto al debe. */
  @Column({
    name: 'debit',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  debit: number;

  /** Monto al haber. */
  @Column({
    name: 'credit',
    type: 'numeric',
    precision: 18,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  credit: number;

  /** FK al cliente asociado (dimensión analítica). */
  @Column({ name: 'customer_id', type: 'bigint', nullable: true })
  @HideField()
  customerId?: number;

  /** Cliente asociado a la línea. */
  @ManyToOne(() => Customer, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'customer_id' })
  @Field(() => Customer, { nullable: true })
  customer?: Relation<Customer>;

  /** FK al proveedor asociado (dimensión analítica). */
  @Column({ name: 'supplier_id', type: 'bigint', nullable: true })
  @HideField()
  supplierId?: number;

  /** Proveedor asociado a la línea. */
  @ManyToOne(() => Supplier, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'supplier_id' })
  @Field(() => Supplier, { nullable: true })
  supplier?: Relation<Supplier>;

  /** FK al empleado asociado (dimensión analítica). */
  @Column({ name: 'employee_id', type: 'bigint', nullable: true })
  @HideField()
  employeeId?: number;

  /** Empleado asociado a la línea. */
  @ManyToOne(() => Employee, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee, { nullable: true })
  employee?: Relation<Employee>;

  /** Referencia externa de la línea. */
  @Column({ name: 'reference', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reference?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
