import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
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
import { PaymentStatus } from '../../utils/enums';
import { Sale } from './sale.entity';
import { PaymentMethod } from './payment-method.entity';

/**
 * Pago registrado sobre una venta.
 * Una venta puede tener múltiples pagos (pago mixto).
 */
@Entity({ name: 'sale_payments' })
@ObjectType()
export class SalePayment {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del pago */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'sale_id', type: 'bigint' })
  @HideField()
  saleId: number;

  /** Venta que se está pagando */
  @ManyToOne(() => Sale, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sale_id' })
  @Field(() => Sale)
  sale: Relation<Sale>;

  @Column({ name: 'payment_method_id', type: 'bigint' })
  @HideField()
  paymentMethodId: number;

  /** Método de pago utilizado */
  @ManyToOne(() => PaymentMethod, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'payment_method_id' })
  @Field(() => PaymentMethod)
  paymentMethod: Relation<PaymentMethod>;

  /** Monto pagado */
  @Column({ type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  amount: number;

  /** Código de moneda ISO 4217 del pago */
  @Column({ name: 'currency_code', type: 'varchar', length: 3 })
  @Field(() => String)
  currencyCode: string;

  /** Referencia externa del pago (voucher, transferencia…) */
  @Column({ type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reference?: string;

  /** Estado del pago */
  @Column({
    name: 'status',
    type: 'enum',
    enum: PaymentStatus,
    enumName: 'payment_status',
    default: PaymentStatus.COMPLETED,
  })
  @Field(() => PaymentStatus)
  status: PaymentStatus;

  /** Fecha/hora en que se efectuó el pago */
  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  paidAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
