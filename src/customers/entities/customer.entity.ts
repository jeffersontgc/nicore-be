import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { CustomerStatus, CustomerType } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { PriceList } from '../../products/entities/price-list.entity';

/**
 * Cliente de una tienda (tabla `customers`).
 * Puede ser una persona natural o un negocio, con lista de precios
 * opcional y soporte de crédito.
 */
@Entity({ name: 'customers' })
@ObjectType()
export class Customer {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del cliente. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el cliente. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Tipo de cliente: persona o negocio. */
  @Column({
    name: 'type',
    type: 'enum',
    enum: CustomerType,
    enumName: 'customer_type',
    default: CustomerType.PERSON,
  })
  @Field(() => CustomerType)
  type: CustomerType;

  /** Nombres (solo aplica a personas). */
  @Column({ name: 'firstname', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  firstname?: string;

  /** Apellidos (solo aplica a personas). */
  @Column({ name: 'lastname', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  lastname?: string;

  /** Razón social (solo aplica a negocios). */
  @Column({
    name: 'business_name',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  businessName?: string;

  /** Documento de identidad. */
  @Column({
    name: 'identity_document',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  identityDocument?: string;

  /** Identificación tributaria. */
  @Column({ name: 'tax_id', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  taxId?: string;

  @Column({ name: 'email', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  email?: string;

  @Column({ name: 'phone', type: 'varchar', length: 30, nullable: true })
  @Field(() => String, { nullable: true })
  phone?: string;

  @Column({ name: 'price_list_id', type: 'bigint', nullable: true })
  @HideField()
  priceListId?: number;

  /** Lista de precios asignada al cliente. */
  @ManyToOne(() => PriceList, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'price_list_id' })
  @Field(() => PriceList, { nullable: true })
  priceList?: Relation<PriceList>;

  /** Estado del cliente. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: CustomerStatus,
    enumName: 'customer_status',
    default: CustomerStatus.ACTIVE,
  })
  @Field(() => CustomerStatus)
  status: CustomerStatus;

  /** Indica si el cliente tiene crédito habilitado. */
  @Column({ name: 'credit_enabled', type: 'boolean', default: false })
  @Field(() => Boolean)
  creditEnabled: boolean;

  /** Notas internas sobre el cliente. */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  @HideField()
  deletedAt?: Date;
}
