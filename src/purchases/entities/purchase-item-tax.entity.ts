import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Tax } from '../../products/entities/tax.entity';
import { TaxClassification } from '../../utils/enums';
import { PurchaseItem } from './purchase-item.entity';

/**
 * Impuesto aplicado a un renglón de compra. Congela el nombre y la tasa del
 * impuesto al momento de registrar la compra.
 */
@Entity({ name: 'purchase_item_taxes' })
@ObjectType()
export class PurchaseItemTax {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** FK al renglón de compra. */
  @Column({ name: 'purchase_item_id', type: 'bigint' })
  @HideField()
  purchaseItemId: number;

  /** Renglón de compra al que aplica el impuesto. */
  @ManyToOne(() => PurchaseItem, (item) => item.taxes, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'purchase_item_id' })
  @Field(() => PurchaseItem)
  purchaseItem: Relation<PurchaseItem>;

  /** FK al impuesto de catálogo. */
  @Column({ name: 'tax_id', type: 'bigint' })
  @HideField()
  taxId: number;

  /** Impuesto de catálogo aplicado. */
  @ManyToOne(() => Tax, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tax_id' })
  @Field(() => Tax)
  tax: Relation<Tax>;

  /** Nombre del impuesto al momento de la compra. */
  @Column({ name: 'tax_name', type: 'varchar', length: 150 })
  @Field(() => String)
  taxName: string;

  /** Tasa del impuesto al momento de la compra. */
  @Column({ name: 'tax_rate', type: 'numeric', precision: 8, scale: 4 })
  @Field(() => Float)
  taxRate: number;

  /** Tipo del impuesto al momento de la compra. */
  @Column({
    name: 'tax_classification',
    type: 'enum',
    enum: TaxClassification,
    enumName: 'tax_classification',
  })
  @Field(() => TaxClassification)
  taxClassification: TaxClassification;

  /** Monto de impuesto calculado. */
  @Column({ name: 'tax_amount', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  taxAmount: number;
}
