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
import { PriceList } from '../../products/entities/price-list.entity';
import { Tax } from '../../products/entities/tax.entity';
import { PaymentMethod } from '../../sales/entities/payment-method.entity';
import { StoreBranch } from './store-branch.entity';

/**
 * Configuración operativa a nivel de sucursal. Sus valores son opcionales
 * y sobreescriben (override) la configuración de la tienda cuando existen.
 * Existe como máximo una configuración por sucursal.
 */
@Entity({ name: 'branch_settings' })
@Index(['storeBranchId'], { unique: true })
@ObjectType()
export class BranchSetting {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la configuración de sucursal. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la sucursal configurada. */
  @Column({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  /** Sucursal a la que aplica esta configuración. */
  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  /** Permite vender con stock negativo (override de la tienda). */
  @Column({ name: 'allow_negative_stock', type: 'boolean', nullable: true })
  @Field(() => Boolean, { nullable: true })
  allowNegativeStock?: boolean;

  /** Permite ventas a crédito (override de la tienda). */
  @Column({ name: 'allow_credit_sales', type: 'boolean', nullable: true })
  @Field(() => Boolean, { nullable: true })
  allowCreditSales?: boolean;

  /**
   * Sesión de caja por cajero (override de la tienda). Nulo hereda: una
   * sucursal grande puede querer turnos aunque la tienda no los use.
   */
  @Column({ name: 'cash_session_per_user', type: 'boolean', nullable: true })
  @Field(() => Boolean, { nullable: true })
  cashSessionPerUser?: boolean;

  /** Habilita comisiones (override de la tienda). */
  @Column({ name: 'commission_enabled', type: 'boolean', nullable: true })
  @Field(() => Boolean, { nullable: true })
  commissionEnabled?: boolean;

  /** FK a la lista de precios por defecto de la sucursal. */
  @Column({ name: 'default_price_list_id', type: 'bigint', nullable: true })
  @HideField()
  defaultPriceListId?: number;

  /** Lista de precios por defecto de la sucursal. */
  @ManyToOne(() => PriceList, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'default_price_list_id' })
  @Field(() => PriceList, { nullable: true })
  defaultPriceList?: Relation<PriceList>;

  /** FK al impuesto por defecto de la sucursal. */
  @Column({ name: 'default_tax_id', type: 'bigint', nullable: true })
  @HideField()
  defaultTaxId?: number;

  /** Impuesto por defecto de la sucursal. */
  @ManyToOne(() => Tax, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'default_tax_id' })
  @Field(() => Tax, { nullable: true })
  defaultTax?: Relation<Tax>;

  /** FK al método de pago por defecto de la sucursal. */
  @Column({ name: 'default_payment_method_id', type: 'bigint', nullable: true })
  @HideField()
  defaultPaymentMethodId?: number;

  /** Método de pago por defecto de la sucursal. */
  @ManyToOne(() => PaymentMethod, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'default_payment_method_id' })
  @Field(() => PaymentMethod, { nullable: true })
  defaultPaymentMethod?: Relation<PaymentMethod>;

  /** Código de moneda ISO 4217 (override de la tienda). */
  @Column({ name: 'currency_code', type: 'varchar', length: 3, nullable: true })
  @Field(() => String, { nullable: true })
  currencyCode?: string;

  /** Zona horaria IANA (override de la tienda). */
  @Column({ name: 'timezone', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  timezone?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
