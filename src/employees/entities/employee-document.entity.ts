import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Employee } from './employee.entity';

/**
 * Documento asociado a un empleado (tabla `employee_documents`):
 * contratos escaneados, identificaciones, certificados, etc.
 */
@Entity({ name: 'employee_documents' })
@ObjectType()
export class EmployeeDocument {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del documento. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado dueño del documento. */
  @ManyToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  /** Tipo de documento (ej. ID, CONTRACT, CERTIFICATE). */
  @Column({ name: 'document_type', type: 'varchar', length: 100 })
  @Field(() => String)
  documentType: string;

  @Column({ name: 'name', type: 'varchar', length: 255 })
  @Field(() => String)
  name: string;

  /** URL del archivo almacenado. */
  @Column({ name: 'file_url', type: 'varchar', length: 1000 })
  @Field(() => String)
  fileUrl: string;

  /** Fecha de vencimiento del documento. */
  @Column({ name: 'expires_at', type: 'date', nullable: true })
  @Field(() => String, { nullable: true })
  expiresAt?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
