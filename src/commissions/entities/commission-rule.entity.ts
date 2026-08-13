import { Field, Float, HideField, Int, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Category } from '../../products/entities/category.entity';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { CommissionRuleType } from '../../utils/enums';
import { CommissionPlan } from './commission-plan.entity';

/**
 * Regla de cálculo de comisión dentro de un plan. Define el tipo de regla
 * (porcentaje sobre venta, monto fijo, bono por meta, etc.) y sus parámetros,
 * opcionalmente acotada a una variante de producto o a una categoría.
 */
@Entity({ name: 'commission_rules' })
@ObjectType()
export class CommissionRule {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la regla. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK al plan de comisiones al que pertenece la regla. */
  @Column({ name: 'commission_plan_id', type: 'bigint' })
  @HideField()
  commissionPlanId: number;

  /** Plan de comisiones al que pertenece la regla. */
  @ManyToOne(() => CommissionPlan, (plan) => plan.rules, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'commission_plan_id' })
  @Field(() => CommissionPlan)
  commissionPlan: Relation<CommissionPlan>;

  /** Tipo de regla de comisión. */
  @Column({
    name: 'rule_type',
    type: 'enum',
    enum: CommissionRuleType,
    enumName: 'commission_rule_type',
  })
  @Field(() => CommissionRuleType)
  ruleType: CommissionRuleType;

  /** Porcentaje aplicado (para reglas porcentuales). */
  @Column({
    name: 'percentage',
    type: 'numeric',
    precision: 8,
    scale: 4,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  percentage?: number;

  /** Monto fijo aplicado (para reglas de monto fijo). */
  @Column({
    name: 'fixed_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  fixedAmount?: number;

  /** Monto mínimo de la venta para que aplique la regla. */
  @Column({
    name: 'minimum_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  minimumAmount?: number;

  /** Monto meta (para reglas de bono por objetivo). */
  @Column({
    name: 'target_amount',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  targetAmount?: number;

  /** FK a la variante de producto acotada por la regla. */
  @Column({ name: 'product_variant_id', type: 'bigint', nullable: true })
  @HideField()
  productVariantId?: number;

  /** Variante de producto a la que se acota la regla. */
  @ManyToOne(() => ProductVariant, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant, { nullable: true })
  productVariant?: Relation<ProductVariant>;

  /** FK a la categoría acotada por la regla. */
  @Column({ name: 'category_id', type: 'bigint', nullable: true })
  @HideField()
  categoryId?: number;

  /** Categoría de productos a la que se acota la regla. */
  @ManyToOne(() => Category, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'category_id' })
  @Field(() => Category, { nullable: true })
  category?: Relation<Category>;

  /** Prioridad de evaluación de la regla (mayor = se evalúa primero). */
  @Column({ name: 'priority', type: 'integer', default: 0 })
  @Field(() => Int)
  priority: number;

  /** Indica si la regla está activa. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;
}
