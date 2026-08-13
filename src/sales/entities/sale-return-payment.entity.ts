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
import { RefundStatus } from '../../utils/enums';
import { SaleReturn } from './sale-return.entity';
import { PaymentMethod } from './payment-method.entity';

/**
 * Reembolso asociado a una devolución de venta.
 * Registra el método de pago, el monto y el estado del reembolso.
 */
@Entity({ name: 'sale_return_payments' })
@ObjectType()
export class SaleReturnPayment {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del reembolso */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'return_id', type: 'bigint' })
  @HideField()
  returnId: number;

  /** Devolución a la que corresponde el reembolso */
  @ManyToOne(() => SaleReturn, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'return_id' })
  @Field(() => SaleReturn)
  saleReturn: Relation<SaleReturn>;

  @Column({ name: 'payment_method_id', type: 'bigint' })
  @HideField()
  paymentMethodId: number;

  /** Método de pago con el que se reembolsa */
  @ManyToOne(() => PaymentMethod, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'payment_method_id' })
  @Field(() => PaymentMethod)
  paymentMethod: Relation<PaymentMethod>;

  /** Monto reembolsado */
  @Column({ type: 'numeric', precision: 15, scale: 2 })
  @Field(() => Float)
  amount: number;

  /** Referencia externa del reembolso */
  @Column({ type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  reference?: string;

  /** Estado del reembolso */
  @Column({
    name: 'status',
    type: 'enum',
    enum: RefundStatus,
    enumName: 'refund_status',
    default: RefundStatus.COMPLETED,
  })
  @Field(() => RefundStatus)
  status: RefundStatus;

  /** Fecha/hora en que se efectuó el reembolso */
  @Column({ name: 'refunded_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  refundedAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
