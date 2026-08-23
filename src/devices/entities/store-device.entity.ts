import { Field, HideField, ObjectType } from '@nestjs/graphql';
import { GraphQLJSON } from 'graphql-scalars';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { DeviceConnection, DeviceKind } from '../../utils/enums';
import { DeviceModel } from './device-model.entity';

/**
 * Un aparato que una tienda tiene enchufado.
 *
 * Puede **no** apuntar a ningún modelo del catálogo: un aparato desconocido se
 * registra igual y se usa a ciegas, que es mejor que no dejar registrarlo y
 * obligar al dueño a comprarse otro.
 */
@Entity('store_devices')
@ObjectType()
export class StoreDevice {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  @Column({ name: 'store_branch_id', type: 'bigint', nullable: true })
  @HideField()
  storeBranchId?: number | null;

  @Column({ name: 'device_model_id', type: 'bigint', nullable: true })
  @HideField()
  deviceModelId?: number | null;

  @ManyToOne(() => DeviceModel, { nullable: true })
  @JoinColumn({ name: 'device_model_id' })
  @Field(() => DeviceModel, { nullable: true })
  deviceModel?: DeviceModel | null;

  @Column({ type: 'enum', enum: DeviceKind })
  @Field(() => DeviceKind)
  kind: DeviceKind;

  @Column({ type: 'enum', enum: DeviceConnection })
  @Field(() => DeviceConnection)
  connection: DeviceConnection;

  /** Como lo llama la tienda: «la del mostrador», «la de bodega». */
  @Column({ type: 'varchar', length: 120 })
  @Field(() => String)
  name: string;

  /** La MAC, el `VID:PID`, la ruta del puerto o la IP. */
  @Column({ type: 'varchar', length: 190, nullable: true })
  @Field(() => String, { nullable: true })
  identifier?: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  /** El que se usa cuando no se dice cuál. Uno por tipo y sucursal. */
  @Column({ name: 'is_default', type: 'boolean', default: false })
  @Field(() => Boolean)
  isDefault: boolean;

  @Column({ name: 'last_seen_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  lastSeenAt?: Date | null;

  @Column({ name: 'last_error', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  lastError?: string | null;

  /**
   * Ajustes propios del aparato: columnas, corte automático, pulso de gaveta.
   *
   * En JSON porque cada tipo tiene los suyos, y una columna por cada opción de
   * cada familia sería una tabla imposible de mantener.
   */
  @Column({ type: 'jsonb', nullable: true })
  @Field(() => GraphQLJSON, { nullable: true })
  settings?: unknown;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @HideField()
  updatedAt: Date;
}
