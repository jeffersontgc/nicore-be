import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';

import { PosTemplate } from '../../utils/enums';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { PriceList } from '../../products/entities/price-list.entity';
import { Tax } from '../../products/entities/tax.entity';
import { PaymentMethod } from '../../sales/entities/payment-method.entity';
import { Store } from './store.entity';

/**
 * Configuración operativa a nivel de tienda: políticas de inventario,
 * ventas a crédito, comisiones y valores por defecto de precios,
 * impuestos y métodos de pago.
 */
@Entity({ name: 'store_settings' })
@ObjectType()
export class StoreSetting {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la configuración. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda configurada. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que aplica esta configuración. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Permite vender con stock negativo. */
  @Column({ name: 'allow_negative_stock', type: 'boolean', default: false })
  @Field(() => Boolean)
  allowNegativeStock: boolean;

  /** Habilita el fiado en la tienda. Una sucursal puede sobrescribirlo. */
  @Column({ name: 'allow_credit_sales', type: 'boolean', default: false })
  @Field(() => Boolean)
  allowCreditSales: boolean;

  /**
   * Límite de crédito que se propone al abrir la cuenta de un deudor nuevo,
   * para no teclearlo en cada alta. El dueño lo ajusta por cliente.
   */
  @Column({
    name: 'default_credit_limit',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  defaultCreditLimit: number;

  /**
   * Si cada cajero abre y cierra su propia sesión de caja.
   *
   * Con `true` el faltante tiene dueño: al cambiar de turno se cuenta el
   * dinero. Con `false` la caja se abre una vez y todos venden en ella —más
   * cómodo, pero el descuadre aparece al final sin responsable. Se sigue
   * sabiendo quién hizo cada movimiento en ambos casos.
   */
  @Column({ name: 'cash_session_per_user', type: 'boolean', default: true })
  @Field(() => Boolean)
  cashSessionPerUser: boolean;

  /**
   * Si la tienda traslada impuesto en sus ventas.
   *
   * En `false` —el valor por defecto— el impuesto no existe para esa tienda:
   * ni se calcula ni se muestra. Es el caso de la pulpería de cuota fija, que
   * paga una cuota mensual y no traslada IVA; mostrarle "IVA: C$0.00" en el
   * ticket parece un fallo del sistema.
   *
   * En `true` el impuesto se resuelve **por producto** (`product_variant_taxes`)
   * y no por tienda: un mismo negocio vende arroz exento y gaseosa gravada en
   * el mismo ticket. Ver `Tax.isInclusive` para si el precio del estante ya lo
   * incluye.
   *
   * No tiene override por sucursal: el régimen fiscal es de la persona
   * jurídica, y dos sucursales de la misma tienda no pueden estar en regímenes
   * distintos.
   */
  @Column({ name: 'tax_enabled', type: 'boolean', default: false })
  @Field(() => Boolean)
  taxEnabled: boolean;

  /** Habilita el cálculo de comisiones para vendedores. */
  /**
   * La disposición del punto de venta.
   *
   * Preferencia de **presentación**: no cambia qué se puede hacer ni cómo se
   * calcula nada, solo dónde está cada cosa en pantalla. Texto y no enum de
   * Postgres para que añadir una plantilla sea un despliegue del frontend y no
   * un `ALTER TYPE`.
   */
  @Column({
    name: 'selected_template',
    type: 'varchar',
    length: 40,
    default: PosTemplate.default_template,
  })
  @Field(() => PosTemplate)
  selectedTemplate: PosTemplate;

  @Column({ name: 'commission_enabled', type: 'boolean', default: false })
  @Field(() => Boolean)
  commissionEnabled: boolean;

  /** FK a la lista de precios por defecto. */
  @Column({ name: 'default_price_list_id', type: 'bigint', nullable: true })
  @HideField()
  defaultPriceListId?: number;

  /** Lista de precios por defecto de la tienda. */
  @ManyToOne(() => PriceList, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'default_price_list_id' })
  @Field(() => PriceList, { nullable: true })
  defaultPriceList?: Relation<PriceList>;

  /** FK al impuesto por defecto. */
  @Column({ name: 'default_tax_id', type: 'bigint', nullable: true })
  @HideField()
  defaultTaxId?: number;

  /** Impuesto por defecto de la tienda. */
  @ManyToOne(() => Tax, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'default_tax_id' })
  @Field(() => Tax, { nullable: true })
  defaultTax?: Relation<Tax>;

  /** FK al método de pago por defecto. */
  @Column({ name: 'default_payment_method_id', type: 'bigint', nullable: true })
  @HideField()
  defaultPaymentMethodId?: number;

  /** Método de pago por defecto de la tienda. */
  @ManyToOne(() => PaymentMethod, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'default_payment_method_id' })
  @Field(() => PaymentMethod, { nullable: true })
  defaultPaymentMethod?: Relation<PaymentMethod>;

  /** Código de país fiscal ISO 3166-1 alpha-3. */
  @Column({
    name: 'fiscal_country_code',
    type: 'varchar',
    length: 3,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  fiscalCountryCode?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
