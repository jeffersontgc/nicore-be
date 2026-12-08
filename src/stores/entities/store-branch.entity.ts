import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { BranchStatus } from '../../utils/enums';
import { BranchSetting } from './branch-setting.entity';
import { Store } from './store.entity';

/**
 * Sucursal de una tienda. Cada tienda puede tener múltiples sucursales;
 * el código de sucursal es único dentro de la tienda.
 */
@Entity({ name: 'store_branches' })
@Index(['storeId', 'code'], { unique: true })
@ObjectType()
export class StoreBranch {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la sucursal. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda propietaria de la sucursal. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece la sucursal. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Nombre de la sucursal. */
  @Column({ name: 'name', type: 'varchar', length: 255 })
  @Field(() => String)
  name: string;

  /** Código de la sucursal (único por tienda). */
  @Column({ name: 'code', type: 'varchar', length: 100 })
  @Field(() => String)
  code: string;

  /** Dirección física de la sucursal. */
  @Column({ name: 'address', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  address?: string;

  /** Teléfono de contacto de la sucursal. */
  @Column({ name: 'phone', type: 'varchar', length: 30, nullable: true })
  @Field(() => String, { nullable: true })
  phone?: string;

  /**
   * Serie de facturación (DT 09-2007). `null` = la sucursal no puede facturar.
   * El índice único parcial `(store_id, invoice_series)` vive en la migración
   * `1757500000000-SaleInvoicing` (TypeORM no lo declara sin `synchronize`).
   */
  @Column({
    name: 'invoice_series',
    type: 'varchar',
    length: 5,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  invoiceSeries?: string | null;

  /** Número de autorización DGI de la serie. Opcional y editable. */
  @Column({
    name: 'dgi_authorization_number',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  dgiAuthorizationNumber?: string | null;

  /** Fecha de la autorización, `YYYY-MM-DD`. */
  @Column({ name: 'dgi_authorization_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  dgiAuthorizationDate?: string | null;

  /** Estado de la sucursal. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: BranchStatus,
    enumName: 'branch_status',
    default: BranchStatus.ACTIVE,
  })
  @Field(() => BranchStatus)
  status: BranchStatus;

  /** Indica si es la sucursal principal de la tienda. */
  @Column({ name: 'is_main', type: 'boolean', default: false })
  @Field(() => Boolean)
  isMain: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  @HideField()
  deletedAt?: Date;

  /**
   * Configuración operativa propia.
   *
   * Se declara aquí para poder traerla junto con la sucursal en una sola
   * consulta: la pantalla que las administra necesita las dos cosas a la vez, y
   * pedirlas por separado serían dos viajes por cada sucursal.
   *
   * Es opcional en el tipo porque solo viene cuando se pide la relación, no
   * porque pueda faltar: el alta crea siempre su fila.
   */
  @OneToOne(() => BranchSetting, (settings) => settings.storeBranch)
  @Field(() => BranchSetting, { nullable: true })
  settings?: Relation<BranchSetting>;
}
