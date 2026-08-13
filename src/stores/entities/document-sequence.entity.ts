import { Field, HideField, Int, ObjectType } from '@nestjs/graphql';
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
import { DocumentType } from '../../utils/enums';
import { Store } from './store.entity';
import { StoreBranch } from './store-branch.entity';

/**
 * Secuencia de numeración de documentos (cotización, orden, recibo,
 * factura, nota de crédito) por tienda y opcionalmente por sucursal.
 * Nota: esta tabla no tiene columna `uuid` en el SQL fuente.
 */
@Entity({ name: 'document_sequences' })
@Index(['storeId', 'storeBranchId', 'documentType'], { unique: true })
@ObjectType()
export class DocumentSequence {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK a la tienda dueña de la secuencia. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda dueña de la secuencia. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal (opcional; secuencia global de tienda si es nula). */
  @Column({ name: 'store_branch_id', type: 'bigint', nullable: true })
  @HideField()
  storeBranchId?: number;

  /** Sucursal a la que aplica la secuencia (si es específica de sucursal). */
  @ManyToOne(() => StoreBranch, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch, { nullable: true })
  storeBranch?: Relation<StoreBranch>;

  /** Tipo de documento que numera la secuencia. */
  @Column({
    name: 'document_type',
    type: 'enum',
    enum: DocumentType,
    enumName: 'document_type',
  })
  @Field(() => DocumentType)
  documentType: DocumentType;

  /** Prefijo del número de documento (ej. FAC-). */
  @Column({ name: 'prefix', type: 'varchar', length: 30, nullable: true })
  @Field(() => String, { nullable: true })
  prefix?: string;

  /** Último número emitido de la secuencia. */
  @Column({ name: 'current_number', type: 'bigint', default: 0 })
  @Field(() => Int)
  currentNumber: number;

  /** Cantidad de dígitos para el relleno con ceros (padding). */
  @Column({ name: 'padding', type: 'integer', default: 6 })
  @Field(() => Int)
  padding: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
