import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';

/**
 * Tipo de licencia o permiso configurable por tienda (tabla `employee_leave_types`).
 * El nombre es único por tienda.
 */
@Entity({ name: 'employee_leave_types' })
@Index(['storeId', 'name'], { unique: true })
@ObjectType()
export class EmployeeLeaveType {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del tipo de licencia. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el tipo de licencia. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'name', type: 'varchar', length: 100 })
  @Field(() => String)
  name: string;

  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Indica si la licencia es remunerada. */
  @Column({ name: 'is_paid', type: 'boolean', default: false })
  @Field(() => Boolean)
  isPaid: boolean;

  /** Indica si la licencia requiere aprobación. */
  @Column({ name: 'requires_approval', type: 'boolean', default: true })
  @Field(() => Boolean)
  requiresApproval: boolean;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
