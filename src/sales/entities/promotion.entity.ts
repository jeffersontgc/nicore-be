import { Field, Float, HideField, Int, ObjectType } from '@nestjs/graphql';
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
import { PromotionType } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';

/**
 * Promoción/campaña de descuento de una tienda.
 * Define tipo, valor, vigencia, límites de uso y condiciones mínimas.
 */
@Entity({ name: 'promotions' })
@ObjectType()
@Index(['storeId', 'code'], { unique: true })
export class Promotion {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la promoción */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda dueña de la promoción */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Nombre de la promoción */
  @Column({ type: 'varchar', length: 255 })
  @Field(() => String)
  name: string;

  /** Código promocional (único por tienda) */
  @Column({ type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  code?: string;

  /** Tipo de promoción (porcentaje o monto fijo) */
  @Column({
    name: 'type',
    type: 'enum',
    enum: PromotionType,
    enumName: 'promotion_type',
  })
  @Field(() => PromotionType)
  type: PromotionType;

  /** Valor del descuento (porcentaje o monto según el tipo) */
  @Column({ type: 'numeric', precision: 15, scale: 4 })
  @Field(() => Float)
  value: number;

  /** Subtotal mínimo requerido para aplicar la promoción */
  @Column({
    name: 'minimum_subtotal',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  minimumSubtotal?: number;

  /** Descuento máximo que puede otorgar la promoción */
  @Column({
    name: 'maximum_discount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  maximumDiscount?: number;

  /** Inicio de vigencia */
  @Column({ name: 'starts_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  startsAt?: Date;

  /** Fin de vigencia */
  @Column({ name: 'ends_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  endsAt?: Date;

  /** Límite de usos de la promoción */
  @Column({ name: 'usage_limit', type: 'int', nullable: true })
  @Field(() => Int, { nullable: true })
  usageLimit?: number;

  /** Cantidad de veces que se ha usado */
  @Column({ name: 'usage_count', type: 'int', default: 0 })
  @Field(() => Int)
  usageCount: number;

  /** Indica si la promoción está activa */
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
