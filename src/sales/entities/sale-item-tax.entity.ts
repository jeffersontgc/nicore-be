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
import { SaleItem } from './sale-item.entity';

/**
 * Impuesto aplicado a un renglón de venta.
 * Snapshot del nombre y tasa del impuesto al momento de la venta.
 */
@Entity({ name: 'sale_item_taxes' })
@ObjectType()
export class SaleItemTax {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'sale_item_id', type: 'bigint' })
  @HideField()
  saleItemId: number;

  /** Renglón de venta al que aplica el impuesto */
  @ManyToOne(() => SaleItem, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_item_id' })
  @Field(() => SaleItem)
  saleItem: Relation<SaleItem>;

  @Column({ name: 'tax_id', type: 'bigint' })
  @HideField()
  taxId: number;

  /** Impuesto de catálogo aplicado */
  @ManyToOne(() => Tax, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'tax_id' })
  @Field(() => Tax)
  tax: Relation<Tax>;

  /** Nombre del impuesto al momento de la venta */
  @Column({ name: 'tax_name', type: 'varchar', length: 150 })
  @Field(() => String)
  taxName: string;

  /** Tasa del impuesto al momento de la venta */
  @Column({ name: 'tax_rate', type: 'numeric', precision: 8, scale: 4 })
  @Field(() => Float)
  taxRate: number;

  /** Monto de impuesto calculado */
  @Column({ name: 'tax_amount', type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  taxAmount: number;
}
