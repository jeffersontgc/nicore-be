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
import { User } from '../../users/entities/user.entity';

/**
 * Dispositivo de notificación (tabla `notification_devices`).
 * Token push registrado por un usuario para recibir notificaciones
 * en un dispositivo concreto. Único por (`user_id`, `device_token`).
 */
@Entity({ name: 'notification_devices' })
@ObjectType()
export class NotificationDevice {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del dispositivo. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'user_id', type: 'bigint' })
  @HideField()
  userId: number;

  /** Usuario dueño del dispositivo. */
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  @Field(() => User)
  user: Relation<User>;

  /** Token push del dispositivo entregado por el proveedor. */
  @Column({ name: 'device_token', type: 'varchar', length: 1000 })
  @Field(() => String)
  deviceToken: string;

  /** Plataforma del dispositivo (ios, android, web…). */
  @Column({ name: 'platform', type: 'varchar', length: 50, nullable: true })
  @Field(() => String, { nullable: true })
  platform?: string;

  /** Nombre legible del dispositivo. */
  @Column({ name: 'device_name', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  deviceName?: string;

  /** Versión de la aplicación instalada en el dispositivo. */
  @Column({ name: 'app_version', type: 'varchar', length: 50, nullable: true })
  @Field(() => String, { nullable: true })
  appVersion?: string;

  /** Indica si el dispositivo sigue activo para recibir notificaciones. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  /** Última vez que el dispositivo se reportó activo. */
  @Column({ name: 'last_seen_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  lastSeenAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
