import { Field, HideField, Int, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { Store } from '../../stores/entities/store.entity';
import { ServiceCategory } from './service-category.entity';

/**
 * Servicio agendable de una tienda (tabla `services`).
 * Cada servicio está ligado 1:1 a una variante de producto (para precios e
 * impuestos) y define su duración y buffers de agenda. El nombre es único
 * por tienda.
 */
@Entity({ name: 'services' })
@Index(['storeId', 'name'], { unique: true })
@ObjectType()
export class Service {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del servicio. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda propietaria del servicio. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'service_category_id', type: 'bigint', nullable: true })
  @HideField()
  serviceCategoryId?: number;

  /** Categoría a la que pertenece el servicio. */
  @ManyToOne(() => ServiceCategory, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'service_category_id' })
  @Field(() => ServiceCategory, { nullable: true })
  serviceCategory?: Relation<ServiceCategory>;

  @Column({ name: 'product_variant_id', type: 'bigint', unique: true })
  @HideField()
  productVariantId: number;

  /** Variante de producto asociada 1:1 al servicio. */
  @OneToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_variant_id' })
  @Field(() => ProductVariant)
  productVariant: Relation<ProductVariant>;

  /** Nombre del servicio (único por tienda). */
  @Column({ name: 'name', type: 'varchar', length: 255 })
  @Field(() => String)
  name: string;

  /** Descripción del servicio. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Duración del servicio en minutos. */
  @Column({ name: 'duration_minutes', type: 'integer' })
  @Field(() => Int)
  durationMinutes: number;

  /** Minutos de preparación antes del servicio. */
  @Column({ name: 'buffer_before_minutes', type: 'integer', default: 0 })
  @Field(() => Int)
  bufferBeforeMinutes: number;

  /** Minutos de limpieza/descanso después del servicio. */
  @Column({ name: 'buffer_after_minutes', type: 'integer', default: 0 })
  @Field(() => Int)
  bufferAfterMinutes: number;

  /** Indica si el servicio requiere cita previa. */
  @Column({ name: 'requires_appointment', type: 'boolean', default: true })
  @Field(() => Boolean)
  requiresAppointment: boolean;

  /** Indica si el servicio está activo. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
