import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { SaleStatus } from '../../utils/enums';
import { User } from '../../users/entities/user.entity';
import { Sale } from './sale.entity';

/**
 * Historial de cambios de estado de una venta.
 * Registra el estado anterior, el nuevo, el motivo y quién lo cambió.
 */
@Entity({ name: 'sale_status_history' })
@ObjectType()
export class SaleStatusHistory {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'sale_id', type: 'bigint' })
  @HideField()
  saleId: number;

  /** Venta cuyo estado cambió */
  @ManyToOne(() => Sale, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_id' })
  @Field(() => Sale)
  sale: Relation<Sale>;

  /** Estado anterior de la venta */
  @Column({
    name: 'old_status',
    type: 'enum',
    enum: SaleStatus,
    enumName: 'sale_status',
    nullable: true,
  })
  @Field(() => SaleStatus, { nullable: true })
  oldStatus?: SaleStatus;

  /** Nuevo estado de la venta */
  @Column({
    name: 'new_status',
    type: 'enum',
    enum: SaleStatus,
    enumName: 'sale_status',
  })
  @Field(() => SaleStatus)
  newStatus: SaleStatus;

  /** Motivo del cambio de estado */
  @Column({ type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  reason?: string;

  @Column({ name: 'changed_by', type: 'bigint', nullable: true })
  @HideField()
  changedBy?: number;

  /** Usuario que realizó el cambio de estado */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'changed_by' })
  @Field(() => User, { nullable: true })
  changedByUser?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
