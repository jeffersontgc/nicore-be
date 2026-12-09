import { Field, Float, HideField, ObjectType } from '@nestjs/graphql';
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
import { Store } from '../../stores/entities/store.entity';
import { TaxClassification } from '../../utils/enums';

/**
 * Impuesto configurado por tienda (IVA, IEPS, etc.).
 */
@Entity({ name: 'taxes' })
@ObjectType()
@Index(['storeId', 'code'], { unique: true })
export class Tax {
  /** Identificador numérico interno (nunca expuesto en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del impuesto. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el impuesto. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Código del impuesto (único por tienda). */
  @Column({ name: 'code', type: 'varchar', length: 100 })
  @Field(() => String)
  code: string;

  /** Nombre del impuesto. */
  @Column({ name: 'name', type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  /** Tasa del impuesto (ej. 0.16 = 16%). */
  @Column({ name: 'rate', type: 'numeric', precision: 8, scale: 4 })
  @Field(() => Float)
  rate: number;

  /** Indica si el impuesto está incluido en el precio. */
  @Column({ name: 'is_inclusive', type: 'boolean', default: false })
  @Field(() => Boolean)
  isInclusive: boolean;

  /**
   * Tipo del impuesto: gravado (tasa > 0), exento, exonerado o exportación a
   * 0 %. Una variante sin impuesto asignado sigue contando como exenta.
   */
  @Column({
    name: 'classification',
    type: 'enum',
    enum: TaxClassification,
    enumName: 'tax_classification',
    default: TaxClassification.GRAVADO,
  })
  @Field(() => TaxClassification)
  classification: TaxClassification;

  /** Indica si el impuesto está activo. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  /** Fecha de creación. */
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  /** Fecha de última actualización. */
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
