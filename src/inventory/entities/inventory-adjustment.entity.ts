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
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { User } from '../../users/entities/user.entity';
import { InventoryAdjustmentStatus } from '../../utils/enums';
import { InventoryAdjustmentItem } from './inventory-adjustment-item.entity';

/**
 * Ajuste de inventario. Documento que corrige las existencias de una
 * sucursal (mermas, daños, conteos manuales, etc.).
 */
@Entity({ name: 'inventory_adjustments' })
@Index(['storeBranchId', 'adjustmentNumber'], { unique: true })
@ObjectType()
export class InventoryAdjustment {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del ajuste. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria del ajuste. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal ajustada. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal cuyas existencias se ajustan. */
  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** Número correlativo del ajuste. */
  @Column({ name: 'adjustment_number', type: 'varchar', length: 50 })
  @Field(() => String)
  adjustmentNumber: string;

  /** Estado del ajuste. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: InventoryAdjustmentStatus,
    enumName: 'inventory_adjustment_status',
    default: InventoryAdjustmentStatus.DRAFT,
  })
  @Field(() => InventoryAdjustmentStatus)
  status: InventoryAdjustmentStatus;

  /** Motivo general del ajuste. */
  @Column({ name: 'reason', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reason?: string;

  /** Notas adicionales. */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  /** FK al usuario que creó el ajuste. */
  @Column({ name: 'created_by', type: 'bigint' })
  @HideField()
  createdBy: number;

  /** Usuario que creó el ajuste. */
  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'created_by' })
  @Field(() => User)
  createdByUser: Relation<User>;

  /** FK al usuario que contabilizó (posteó) el ajuste. */
  @Column({ name: 'posted_by', type: 'bigint', nullable: true })
  @HideField()
  postedBy?: number;

  /** Usuario que contabilizó (posteó) el ajuste. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'posted_by' })
  @Field(() => User, { nullable: true })
  postedByUser?: Relation<User>;

  /** Fecha/hora en que el ajuste fue contabilizado. */
  @Column({ name: 'posted_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  postedAt?: Date;

  /** Ítems (líneas) del ajuste. */
  @OneToMany(() => InventoryAdjustmentItem, (item) => item.adjustment)
  @Field(() => [InventoryAdjustmentItem], { nullable: true })
  items?: Relation<InventoryAdjustmentItem>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
