import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { User } from '../../users/entities/user.entity';
import { InventoryCountStatus } from '../../utils/enums';
import { InventoryCountItem } from './inventory-count-item.entity';

/**
 * Conteo físico de inventario. Documento que registra el recuento de
 * existencias de una sucursal para contrastarlo contra el sistema.
 */
@Entity({ name: 'inventory_counts' })
@Index(['storeBranchId', 'countNumber'], { unique: true })
@ObjectType()
export class InventoryCount {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del conteo. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria del conteo. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal contada. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal cuyas existencias se cuentan. */
  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** Número correlativo del conteo. */
  @Column({ name: 'count_number', type: 'varchar', length: 50 })
  @Field(() => String)
  countNumber: string;

  /** Estado del conteo. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: InventoryCountStatus,
    enumName: 'inventory_count_status',
    default: InventoryCountStatus.DRAFT,
  })
  @Field(() => InventoryCountStatus)
  status: InventoryCountStatus;

  /** FK al usuario que inició el conteo. */
  @Column({ name: 'started_by', type: 'bigint', nullable: true })
  @HideField()
  startedBy?: number;

  /** Usuario que inició el conteo. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'started_by' })
  @Field(() => User, { nullable: true })
  startedByUser?: Relation<User>;

  /** FK al usuario que completó el conteo. */
  @Column({ name: 'completed_by', type: 'bigint', nullable: true })
  @HideField()
  completedBy?: number;

  /** Usuario que completó el conteo. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'completed_by' })
  @Field(() => User, { nullable: true })
  completedByUser?: Relation<User>;

  /** Fecha/hora en que se inició el conteo. */
  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  startedAt?: Date;

  /** Fecha/hora en que se completó el conteo. */
  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  completedAt?: Date;

  /** Notas adicionales. */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  /** Ítems (líneas) del conteo. */
  @OneToMany(() => InventoryCountItem, (item) => item.count)
  @Field(() => [InventoryCountItem], { nullable: true })
  items?: Relation<InventoryCountItem>[];
}
