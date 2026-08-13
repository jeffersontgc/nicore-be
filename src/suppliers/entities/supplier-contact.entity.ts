import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
} from 'typeorm';
import { Supplier } from './supplier.entity';

/**
 * Persona de contacto asociada a un proveedor
 * (comercial, cobranzas, logística, etc.).
 */
@Entity({ name: 'supplier_contacts' })
@ObjectType()
export class SupplierContact {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del contacto. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK interna al proveedor dueño del contacto. */
  @Column({ name: 'supplier_id', type: 'bigint' })
  @HideField()
  supplierId: number;

  /** Proveedor al que pertenece el contacto. */
  @ManyToOne(() => Supplier, (supplier) => supplier.contacts, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'supplier_id' })
  @Field(() => Supplier)
  supplier: Relation<Supplier>;

  /** Nombre(s) del contacto. */
  @Column({ name: 'firstname', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  firstname?: string;

  /** Apellido(s) del contacto. */
  @Column({ name: 'lastname', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  lastname?: string;

  /** Cargo o posición del contacto dentro del proveedor. */
  @Column({ name: 'position', type: 'varchar', length: 150, nullable: true })
  @Field(() => String, { nullable: true })
  position?: string;

  /** Correo electrónico del contacto. */
  @Column({ name: 'email', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  email?: string;

  /** Teléfono del contacto. */
  @Column({ name: 'phone', type: 'varchar', length: 30, nullable: true })
  @Field(() => String, { nullable: true })
  phone?: string;

  /** Indica si es el contacto principal del proveedor. */
  @Column({ name: 'is_primary', type: 'boolean', default: false })
  @Field(() => Boolean)
  isPrimary: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
