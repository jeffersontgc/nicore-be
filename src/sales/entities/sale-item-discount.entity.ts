import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { DiscountType } from '../../utils/enums';
import { SaleItem } from './sale-item.entity';
import { Promotion } from './promotion.entity';

/**
 * Descuento aplicado a un renglón (ítem) de venta.
 * Puede originarse de una promoción o ser un descuento manual.
 */
@Entity({ name: 'sale_item_discounts' })
@ObjectType()
export class SaleItemDiscount {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'sale_item_id', type: 'bigint' })
  @HideField()
  saleItemId: number;

  /** Renglón de venta al que aplica el descuento */
  @ManyToOne(() => SaleItem, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_item_id' })
  @Field(() => SaleItem)
  saleItem: Relation<SaleItem>;

  @Column({ name: 'promotion_id', type: 'bigint', nullable: true })
  @HideField()
  promotionId?: number;

  /** Promoción que originó el descuento (opcional) */
  @ManyToOne(() => Promotion, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'promotion_id' })
  @Field(() => Promotion, { nullable: true })
  promotion?: Relation<Promotion>;

  /** Tipo de descuento (porcentaje o monto fijo) */
  @Column({
    name: 'discount_type',
    type: 'enum',
    enum: DiscountType,
    enumName: 'discount_type',
  })
  @Field(() => DiscountType)
  discountType: DiscountType;

  /** Descripción del descuento */
  @Column({ type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Valor del descuento (porcentaje o monto según el tipo) */
  @Column({ type: 'numeric', precision: 15, scale: 4 })
  @Field(() => Float)
  value: number;

  /** Monto efectivo descontado */
  @Column({ type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  amount: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
