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
import { Account } from './account.entity';

/**
 * Mapeo de eventos de negocio a cuentas contables
 * (tabla `accounting_account_mappings`). Permite resolver a qué
 * cuenta se contabiliza cada operación (ej. SALES_REVENUE → 4101).
 */
@Entity({ name: 'accounting_account_mappings' })
@Index(['storeId', 'mappingCode'], { unique: true })
@ObjectType()
export class AccountingAccountMapping {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del mapeo contable. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda dueña del mapeo. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el mapeo contable. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Código del mapeo (único por tienda, ej. SALES_REVENUE). */
  @Column({ name: 'mapping_code', type: 'varchar', length: 100 })
  @Field(() => String)
  mappingCode: string;

  /** FK a la cuenta contable destino. */
  @Column({ name: 'account_id', type: 'bigint' })
  @HideField()
  accountId: number;

  /** Cuenta contable destino del mapeo. */
  @ManyToOne(() => Account, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'account_id' })
  @Field(() => Account)
  account: Relation<Account>;

  /** Descripción del mapeo. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Indica si el mapeo está activo. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;
}
