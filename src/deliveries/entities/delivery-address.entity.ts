import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Delivery } from './delivery.entity';

/**
 * Dirección estructurada de una entrega (tabla `delivery_addresses`).
 * Guarda los datos del destinatario, la dirección completa, su
 * geolocalización y una referencia de ubicación. Relación 1:1 con la entrega.
 */
@Entity({ name: 'delivery_addresses' })
@ObjectType()
export class DeliveryAddress {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la dirección de entrega. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'delivery_id', type: 'bigint', unique: true })
  @HideField()
  deliveryId: number;

  /** Entrega a la que pertenece la dirección (1:1). */
  @OneToOne(() => Delivery, (delivery) => delivery.deliveryAddress, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'delivery_id' })
  @Field(() => Delivery)
  delivery: Relation<Delivery>;

  /** Nombre del destinatario. */
  @Column({ name: 'recipient_name', type: 'varchar', length: 255 })
  @Field(() => String)
  recipientName: string;

  /** Teléfono del destinatario. */
  @Column({
    name: 'recipient_phone',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  recipientPhone?: string;

  /** Dirección de entrega. */
  @Column({ name: 'address', type: 'text' })
  @Field(() => String)
  address: string;

  /** Ciudad de entrega. */
  @Column({ name: 'city', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  city?: string;

  /** Estado/provincia de entrega. */
  @Column({ name: 'state', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  state?: string;

  /** País de entrega. */
  @Column({ name: 'country', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  country?: string;

  /** Código postal de entrega. */
  @Column({ name: 'postal_code', type: 'varchar', length: 30, nullable: true })
  @Field(() => String, { nullable: true })
  postalCode?: string;

  /** Latitud de la ubicación de entrega. */
  @Column({
    name: 'latitude',
    type: 'numeric',
    precision: 10,
    scale: 7,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  latitude?: number;

  /** Longitud de la ubicación de entrega. */
  @Column({
    name: 'longitude',
    type: 'numeric',
    precision: 10,
    scale: 7,
    nullable: true,
  })
  @Field(() => Float, { nullable: true })
  longitude?: number;

  /** Referencia o indicaciones para ubicar la dirección. */
  @Column({ name: 'reference', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  reference?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
