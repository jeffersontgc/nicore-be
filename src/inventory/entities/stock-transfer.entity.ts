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
import { InventoryTransferStatus } from '../../utils/enums';
import { StockTransferItem } from './stock-transfer-item.entity';

/**
 * Traslado de stock entre sucursales de una misma tienda. Controla el ciclo
 * solicitud → aprobación → envío → recepción.
 */
@Entity({ name: 'stock_transfers' })
@Index(['storeId', 'transferNumber'], { unique: true })
@ObjectType()
export class StockTransfer {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del traslado. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria del traslado. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** FK a la sucursal de origen. */
  @Column({ name: 'source_branch_id', type: 'bigint' })
  @HideField()
  sourceBranchId: number;

  /** Sucursal de origen del traslado. */
  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'source_branch_id' })
  @Field(() => StoreBranch)
  sourceBranch: Relation<StoreBranch>;

  /** FK a la sucursal de destino. */
  @Column({ name: 'destination_branch_id', type: 'bigint' })
  @HideField()
  destinationBranchId: number;

  /** Sucursal de destino del traslado. */
  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'destination_branch_id' })
  @Field(() => StoreBranch)
  destinationBranch: Relation<StoreBranch>;

  /** Número correlativo del traslado. */
  @Column({ name: 'transfer_number', type: 'varchar', length: 50 })
  @Field(() => String)
  transferNumber: string;

  /** Estado del traslado. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: InventoryTransferStatus,
    enumName: 'inventory_transfer_status',
    default: InventoryTransferStatus.DRAFT,
  })
  @Field(() => InventoryTransferStatus)
  status: InventoryTransferStatus;

  /** FK al usuario que solicitó el traslado. */
  @Column({ name: 'requested_by', type: 'bigint', nullable: true })
  @HideField()
  requestedBy?: number;

  /** Usuario que solicitó el traslado. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'requested_by' })
  @Field(() => User, { nullable: true })
  requestedByUser?: Relation<User>;

  /** FK al usuario que aprobó el traslado. */
  @Column({ name: 'approved_by', type: 'bigint', nullable: true })
  @HideField()
  approvedBy?: number;

  /** Usuario que aprobó el traslado. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'approved_by' })
  @Field(() => User, { nullable: true })
  approvedByUser?: Relation<User>;

  /** FK al usuario que recibió el traslado. */
  @Column({ name: 'received_by', type: 'bigint', nullable: true })
  @HideField()
  receivedBy?: number;

  /** Usuario que recibió el traslado. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'received_by' })
  @Field(() => User, { nullable: true })
  receivedByUser?: Relation<User>;

  /** Fecha/hora de solicitud. */
  @Column({ name: 'requested_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  requestedAt?: Date;

  /** Fecha/hora de aprobación. */
  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  approvedAt?: Date;

  /** Fecha/hora de envío. */
  @Column({ name: 'shipped_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  shippedAt?: Date;

  /** Fecha/hora de recepción. */
  @Column({ name: 'received_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  receivedAt?: Date;

  /** Notas adicionales. */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  /** Ítems (líneas) del traslado. */
  @OneToMany(() => StockTransferItem, (item) => item.transfer)
  @Field(() => [StockTransferItem], { nullable: true })
  items?: Relation<StockTransferItem>[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
