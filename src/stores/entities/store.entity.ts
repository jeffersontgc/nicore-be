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
import { UserTenant } from '../../users/entities/user-tenant.entity';
import {
  FiscalRegime,
  StoreStatus,
  TaxpayerPersonType,
  TaxpayerSize,
} from '../../utils/enums';
import { BusinessType } from './business-type.entity';

/**
 * Tienda (tenant de negocio) del sistema. Pertenece a un usuario-tenant
 * propietario y está clasificada por un tipo de negocio.
 */
@Entity({ name: 'stores' })
@ObjectType()
export class Store {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la tienda. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK al usuario-tenant propietario de la tienda. */
  @Column({ name: 'user_tenant_id', type: 'bigint' })
  @HideField()
  userTenantId: number;

  /** Usuario-tenant propietario de la tienda. */
  @ManyToOne(() => UserTenant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_tenant_id' })
  @Field(() => UserTenant)
  userTenant: Relation<UserTenant>;

  /** FK al tipo de negocio de la tienda. */
  @Column({ name: 'business_type_id', type: 'bigint' })
  @HideField()
  businessTypeId: number;

  /** Tipo de negocio de la tienda. */
  @ManyToOne(() => BusinessType, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'business_type_id' })
  @Field(() => BusinessType)
  businessType: Relation<BusinessType>;

  /** Nombre comercial de la tienda. */
  @Column({ name: 'name', type: 'varchar', length: 255 })
  @Field(() => String)
  name: string;

  /** Razón social de la tienda. */
  @Column({ name: 'legal_name', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  legalName?: string;

  /** Identificación tributaria (RUC/NIT/RFC). */
  @Column({ name: 'tax_id', type: 'varchar', length: 100, nullable: true })
  @Field(() => String, { nullable: true })
  taxId?: string | null;

  /** Correo electrónico de contacto. */
  @Column({ name: 'email', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  email?: string;

  /** Teléfono de contacto. */
  @Column({ name: 'phone', type: 'varchar', length: 30, nullable: true })
  @Field(() => String, { nullable: true })
  phone?: string;

  /** Dirección física principal. */
  @Column({ name: 'address', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  address?: string;

  /** Estado de la tienda. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: StoreStatus,
    enumName: 'store_status',
    default: StoreStatus.ACTIVE,
  })
  @Field(() => StoreStatus)
  status: StoreStatus;

  /** Código de moneda ISO 4217 (ej. USD, NIO). */
  @Column({ name: 'currency_code', type: 'varchar', length: 3, default: 'USD' })
  @Field(() => String)
  currencyCode: string;

  /** Zona horaria IANA de la tienda. */
  @Column({
    name: 'timezone',
    type: 'varchar',
    length: 100,
    default: 'America/Managua',
  })
  @Field(() => String)
  timezone: string;

  /** Régimen ante la DGI. Nulo = sin declarar. Ver docs/taxes.md. */
  @Column({
    name: 'fiscal_regime',
    type: 'enum',
    enum: FiscalRegime,
    enumName: 'fiscal_regime',
    nullable: true,
  })
  @HideField()
  fiscalRegime?: FiscalRegime | null;

  /** Persona natural o jurídica. Nulo = sin declarar. */
  @Column({
    name: 'taxpayer_person_type',
    type: 'enum',
    enum: TaxpayerPersonType,
    enumName: 'taxpayer_person_type',
    nullable: true,
  })
  @HideField()
  taxpayerPersonType?: TaxpayerPersonType | null;

  /** Categoría de contribuyente (define la tasa del PMD). */
  @Column({
    name: 'taxpayer_size',
    type: 'enum',
    enum: TaxpayerSize,
    enumName: 'taxpayer_size',
    default: TaxpayerSize.RESTO,
  })
  @HideField()
  taxpayerSize: TaxpayerSize;

  /** Si la tienda es agente retenedor. */
  @Column({ name: 'is_withholding_agent', type: 'boolean', default: false })
  @HideField()
  isWithholdingAgent: boolean;

  /** Municipio (texto libre). */
  @Column({
    name: 'municipality',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @HideField()
  municipality?: string | null;

  /** Inicio de operaciones, YYYY-MM-DD. Base de la exención del PMD. */
  @Column({ name: 'operations_started_on', type: 'date', nullable: true })
  @HideField()
  operationsStartedOn?: string | null;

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
