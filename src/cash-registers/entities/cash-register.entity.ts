import { Field, HideField, ObjectType } from '@nestjs/graphql';
import * as typeorm from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';

/**
 * Caja registradora de una sucursal (tabla `cash_registers`).
 * El código es único por sucursal.
 */
@typeorm.Entity({ name: 'cash_registers' })
@typeorm.Index(['storeBranchId', 'code'], { unique: true })
@ObjectType()
export class CashRegister {
  @typeorm.PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la caja. */
  @typeorm.Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @typeorm.Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la caja. */
  @typeorm.ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @typeorm.JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: typeorm.Relation<Store>;

  @typeorm.Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal donde se ubica la caja. */
  @typeorm.ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @typeorm.JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: typeorm.Relation<StoreBranch>;

  /** Nombre de la caja. */
  @typeorm.Column({ name: 'name', type: 'varchar', length: 100 })
  @Field(() => String)
  name: string;

  /** Código único de la caja dentro de la sucursal. */
  @typeorm.Column({ name: 'code', type: 'varchar', length: 50 })
  @Field(() => String)
  code: string;

  /** Indica si la caja está activa. */
  @typeorm.Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  @typeorm.CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @typeorm.UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
