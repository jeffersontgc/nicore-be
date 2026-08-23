import { Field, HideField, ObjectType } from '@nestjs/graphql';
import { GraphQLJSON } from 'graphql-scalars';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import {
  DeviceConnection,
  DeviceKind,
  DeviceReportStatus,
} from '../../utils/enums';

/**
 * Un aparato que no funcionó, reportado por la tienda.
 *
 * Es el camino de vuelta del catálogo: la tienda avisa, el súper administrador
 * lo ve, y de ahí sale una entrada nueva. Sin esto, un aparato sin soporte es
 * un callejón sin salida y el dueño acaba comprándose otro.
 *
 * **La marca y el modelo se copian aquí**, no se dejan solo en la referencia:
 * el reporte tiene que seguir diciendo de qué aparato hablaba aunque la tienda
 * lo borre de su lista al día siguiente.
 */
@Entity('device_reports')
@ObjectType()
export class DeviceReport {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  @Column({ name: 'store_device_id', type: 'bigint', nullable: true })
  @HideField()
  storeDeviceId?: number | null;

  @Column({ name: 'device_model_id', type: 'bigint', nullable: true })
  @HideField()
  deviceModelId?: number | null;

  @Column({ type: 'enum', enum: DeviceKind })
  @Field(() => DeviceKind)
  kind: DeviceKind;

  @Column({ type: 'enum', enum: DeviceConnection })
  @Field(() => DeviceConnection)
  connection: DeviceConnection;

  @Column({ type: 'varchar', length: 80, nullable: true })
  @Field(() => String, { nullable: true })
  make?: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  @Field(() => String, { nullable: true })
  model?: string | null;

  @Column({ type: 'varchar', length: 190, nullable: true })
  @Field(() => String, { nullable: true })
  identifier?: string | null;

  /** Qué pasó, en palabras del dueño. Es lo que más sirve. */
  @Column({ type: 'text' })
  @Field(() => String)
  symptom: string;

  /**
   * Lo que capturó la aplicación: sistema, versión, lo que devolvió el puente
   * nativo. Sin esto hay que pedirlo por teléfono.
   */
  @Column({ type: 'jsonb', nullable: true })
  @Field(() => GraphQLJSON, { nullable: true })
  diagnostics?: unknown;

  @Column({
    type: 'enum',
    enum: DeviceReportStatus,
    default: DeviceReportStatus.OPEN,
  })
  @Field(() => DeviceReportStatus)
  status: DeviceReportStatus;

  @Column({ name: 'resolution_notes', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  resolutionNotes?: string | null;

  @Column({ name: 'reported_by', type: 'bigint', nullable: true })
  @HideField()
  reportedBy?: number | null;

  @Column({ name: 'resolved_by', type: 'bigint', nullable: true })
  @HideField()
  resolvedBy?: number | null;

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  resolvedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @HideField()
  updatedAt: Date;
}
