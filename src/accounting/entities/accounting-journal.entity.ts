import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';

/**
 * Diario contable de una tienda (tabla `accounting_journals`).
 * Agrupa los asientos contables por origen (ventas, compras, general…).
 */
@Entity({ name: 'accounting_journals' })
@Index(['storeId', 'code'], { unique: true })
@ObjectType()
export class AccountingJournal {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del diario contable. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda dueña del diario. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el diario contable. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Código del diario (único por tienda). */
  @Column({ name: 'code', type: 'varchar', length: 50 })
  @Field(() => String)
  code: string;

  /** Nombre del diario contable. */
  @Column({ name: 'name', type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  /** Descripción del diario. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Indica si el diario fue creado por el sistema. */
  @Column({ name: 'is_system', type: 'boolean', default: false })
  @Field(() => Boolean)
  isSystem: boolean;

  /** Indica si el diario está activo. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;
}
