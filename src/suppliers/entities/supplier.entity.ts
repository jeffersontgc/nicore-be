import { Field, Float, HideField, Int, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { FiscalRegime, SupplierStatus, SupplierType } from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { SupplierContact } from './supplier-contact.entity';
import { SupplierAddress } from './supplier-address.entity';

/**
 * Proveedor de una tienda. Puede ser una persona natural o un negocio,
 * con datos fiscales, de contacto y condiciones de crédito/pago.
 */
@Entity({ name: 'suppliers' })
@Index(['storeId', 'supplierCode'], { unique: true })
@ObjectType()
export class Supplier {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del proveedor. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK interna a la tienda dueña del proveedor. */
  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el proveedor. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Tipo de proveedor (persona o negocio). */
  @Column({
    name: 'type',
    type: 'enum',
    enum: SupplierType,
    enumName: 'supplier_type',
    default: SupplierType.BUSINESS,
  })
  @Field(() => SupplierType)
  type: SupplierType;

  /** Nombre(s) del proveedor (cuando es persona). */
  @Column({ name: 'firstname', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  firstname?: string;

  /** Apellido(s) del proveedor (cuando es persona). */
  @Column({ name: 'lastname', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  lastname?: string;

  /** Razón social o nombre comercial (cuando es negocio). */
  @Column({
    name: 'business_name',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  businessName?: string;

  /** Código interno del proveedor (único por tienda). */
  @Column({
    name: 'supplier_code',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  supplierCode?: string;

  /** Documento de identidad del proveedor. */
  @Column({
    name: 'identity_document',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  identityDocument?: string;

  /** Identificación tributaria (RUC/NIT/RFC…). */
  @Column({ name: 'tax_id', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  taxId?: string;

  /** Régimen del proveedor ante la DGI. Nulo = sin declarar. */
  @Column({
    name: 'fiscal_regime',
    type: 'enum',
    enum: FiscalRegime,
    enumName: 'fiscal_regime',
    nullable: true,
  })
  @Field(() => FiscalRegime, { nullable: true })
  fiscalRegime?: FiscalRegime | null;

  /**
   * Código de retención IR por defecto de este proveedor (p. ej. `27` para un
   * profesional persona natural). Nulo = el automático (`22`).
   */
  @Column({
    name: 'ir_withholding_code',
    type: 'varchar',
    length: 10,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  irWithholdingCode?: string | null;

  /** Presenta constancia de no retención: no se le propone retención IR. */
  @Column({
    name: 'is_ir_withholding_exempt',
    type: 'boolean',
    default: false,
  })
  @Field(() => Boolean)
  isIrWithholdingExempt: boolean;

  /** Correo electrónico principal. */
  @Column({ name: 'email', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  email?: string;

  /** Teléfono principal. */
  @Column({ name: 'phone', type: 'varchar', length: 30, nullable: true })
  @Field(() => String, { nullable: true })
  phone?: string;

  /** Sitio web del proveedor. */
  @Column({ name: 'website', type: 'varchar', length: 500, nullable: true })
  @Field(() => String, { nullable: true })
  website?: string;

  /** Estado del proveedor. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: SupplierStatus,
    enumName: 'supplier_status',
    default: SupplierStatus.ACTIVE,
  })
  @Field(() => SupplierStatus)
  status: SupplierStatus;

  /** Días de plazo de pago acordados con el proveedor. */
  @Column({ name: 'payment_terms_days', type: 'int', default: 0 })
  @Field(() => Int)
  paymentTermsDays: number;

  /** Límite de crédito otorgado por el proveedor. */
  @Column({
    name: 'credit_limit',
    type: 'numeric',
    precision: 15,
    scale: 2,
    default: 0,
  })
  @Field(() => Float)
  creditLimit: number;

  /** Notas internas sobre el proveedor. */
  @Column({ name: 'notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string;

  /** Contactos registrados del proveedor. */
  @OneToMany(() => SupplierContact, (contact) => contact.supplier)
  @Field(() => [SupplierContact], { nullable: true })
  contacts?: Relation<SupplierContact>[];

  /** Direcciones registradas del proveedor. */
  @OneToMany(() => SupplierAddress, (address) => address.supplier)
  @Field(() => [SupplierAddress], { nullable: true })
  addresses?: Relation<SupplierAddress>[];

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
