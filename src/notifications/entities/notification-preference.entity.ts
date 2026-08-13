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
import {
  NotificationChannel,
  NotificationPreferenceStatus,
} from '../../utils/enums';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { UserTenant } from '../../users/entities/user-tenant.entity';

/**
 * Preferencia de notificación (tabla `notification_preferences`).
 * Define si un usuario desea recibir un evento por un canal concreto,
 * opcionalmente acotado a una tienda o a una membresía usuario-tenant.
 */
@Entity({ name: 'notification_preferences' })
@ObjectType()
export class NotificationPreference {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público de la preferencia. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'user_id', type: 'bigint' })
  @HideField()
  userId: number;

  /** Usuario dueño de la preferencia. */
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  @Field(() => User)
  user: Relation<User>;

  @Column({ name: 'store_id', type: 'bigint', nullable: true })
  @HideField()
  storeId?: number;

  /** Tienda a la que aplica la preferencia. */
  @ManyToOne(() => Store, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store, { nullable: true })
  store?: Relation<Store>;

  @Column({ name: 'user_tenant_id', type: 'bigint', nullable: true })
  @HideField()
  userTenantId?: number;

  /** Membresía usuario-tenant a la que aplica la preferencia. */
  @ManyToOne(() => UserTenant, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'user_tenant_id' })
  @Field(() => UserTenant, { nullable: true })
  userTenant?: Relation<UserTenant>;

  /** Código del evento al que aplica la preferencia. */
  @Column({ name: 'event_code', type: 'varchar', length: 150 })
  @Field(() => String)
  eventCode: string;

  /** Canal al que aplica la preferencia. */
  @Column({
    name: 'channel',
    type: 'enum',
    enum: NotificationChannel,
    enumName: 'notification_channel',
  })
  @Field(() => NotificationChannel)
  channel: NotificationChannel;

  /** Estado de la preferencia (habilitada o deshabilitada). */
  @Column({
    name: 'status',
    type: 'enum',
    enum: NotificationPreferenceStatus,
    enumName: 'notification_preference_status',
    default: NotificationPreferenceStatus.ENABLED,
  })
  @Field(() => NotificationPreferenceStatus)
  status: NotificationPreferenceStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
