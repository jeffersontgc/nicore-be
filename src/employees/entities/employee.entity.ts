import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';

/**
 * Empleado de una tienda (tabla `employees`).
 * Contiene los datos personales, laborales y de contacto de emergencia.
 */
@Entity({ name: 'employees' })
@Index(['storeId', 'employeeCode'], { unique: true })
@ObjectType()
export class Employee {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del empleado. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  /** Tienda a la que pertenece el empleado. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  /** Código interno del empleado (único por tienda). */
  @Column({
    name: 'employee_code',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  employeeCode?: string;

  /** Documento de identidad. */
  @Column({
    name: 'identity_document',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  identityDocument?: string;

  @Column({ name: 'firstname', type: 'varchar', length: 255 })
  @Field(() => String)
  firstname: string;

  @Column({ name: 'lastname', type: 'varchar', length: 255 })
  @Field(() => String)
  lastname: string;

  @Column({ name: 'email', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  email?: string;

  @Column({ name: 'phone', type: 'varchar', length: 30, nullable: true })
  @Field(() => String, { nullable: true })
  phone?: string;

  /** Fecha de nacimiento. */
  @Column({ name: 'birth_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  birthDate?: string;

  /** Fecha de contratación. */
  @Column({ name: 'hire_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  hireDate?: string;

  /** Fecha de terminación laboral. */
  @Column({ name: 'termination_date', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  terminationDate?: string;

  /** Estado del empleado (ej. ACTIVE, INACTIVE, TERMINATED). */
  @Column({ name: 'status', type: 'varchar', length: 50, default: 'ACTIVE' })
  @Field(() => String)
  status: string;

  @Column({ name: 'address', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  address?: string;

  /** Nombre del contacto de emergencia. */
  @Column({
    name: 'emergency_contact_name',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  emergencyContactName?: string;

  /** Teléfono del contacto de emergencia. */
  @Column({
    name: 'emergency_contact_phone',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  emergencyContactPhone?: string;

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
