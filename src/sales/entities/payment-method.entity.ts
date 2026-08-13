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
  UpdateDateColumn,
} from 'typeorm';
import { PaymentMethodType } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';

/**
 * Método de pago configurado por tienda.
 * Define el comportamiento del cobro (referencia obligatoria, permite vuelto…).
 */
@Entity({ name: 'payment_methods' })
@ObjectType()
@Index(['storeId', 'code'], { unique: true })
export class PaymentMethod {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del método de pago */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda dueña del método de pago */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Código interno del método (único por tienda) */
  @Column({ type: 'varchar', length: 50 })
  @Field(() => String)
  code: string;

  /** Nombre visible del método de pago */
  @Column({ type: 'varchar', length: 100 })
  @Field(() => String)
  name: string;

  /** Tipo de método de pago */
  @Column({
    name: 'type',
    type: 'enum',
    enum: PaymentMethodType,
    enumName: 'payment_method_type',
  })
  @Field(() => PaymentMethodType)
  type: PaymentMethodType;

  /** Indica si el cobro requiere número de referencia */
  @Column({ name: 'requires_reference', type: 'boolean', default: false })
  @Field(() => Boolean)
  requiresReference: boolean;

  /** Indica si el método permite entregar vuelto/cambio */
  @Column({ name: 'allows_change', type: 'boolean', default: false })
  @Field(() => Boolean)
  allowsChange: boolean;

  /** Indica si el método está activo */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
