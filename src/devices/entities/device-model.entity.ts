import { Field, HideField, Int, ObjectType } from '@nestjs/graphql';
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
  DeviceProtocol,
  DeviceSupportStatus,
} from '../../utils/enums';

/**
 * Un modelo de hardware que Nicore sabe manejar.
 *
 * Es **de la plataforma, no de la tienda**: que una Epson TM-T20 hable ESC/POS
 * es cierto en todas partes, y si cada tienda guardara su copia, arreglarlo
 * para una no lo arreglaría para nadie más.
 */
@Entity('device_models')
@ObjectType()
export class DeviceModel {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ type: 'enum', enum: DeviceKind })
  @Field(() => DeviceKind)
  kind: DeviceKind;

  @Column({ type: 'enum', enum: DeviceConnection })
  @Field(() => DeviceConnection)
  connection: DeviceConnection;

  @Column({ type: 'enum', enum: DeviceProtocol })
  @Field(() => DeviceProtocol)
  protocol: DeviceProtocol;

  @Column({ type: 'varchar', length: 80 })
  @Field(() => String)
  make: string;

  @Column({ type: 'varchar', length: 120 })
  @Field(() => String)
  model: string;

  @Column({
    name: 'support_status',
    type: 'enum',
    enum: DeviceSupportStatus,
    default: DeviceSupportStatus.REQUESTED,
  })
  @Field(() => DeviceSupportStatus)
  supportStatus: DeviceSupportStatus;

  /** Solo para impresoras de tickets: decide cuántas columnas caben. */
  @Column({ name: 'paper_width_mm', type: 'int', nullable: true })
  @Field(() => Int, { nullable: true })
  paperWidthMm?: number | null;

  /**
   * Con qué se reconoce solo.
   *
   * Los nombres que anuncia por Bluetooth y los `VID:PID` de USB. Sin esto,
   * emparejar es escribir la marca a mano.
   */
  @Column({ name: 'match_patterns', type: 'text', array: true, default: '{}' })
  @Field(() => [String])
  matchPatterns: string[];

  @Column({ type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  notes?: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @HideField()
  updatedAt: Date;
}
