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
import { User } from '../../users/entities/user.entity';
import { UserTenant } from '../../users/entities/user-tenant.entity';
import { Notification } from './notification.entity';

/**
 * Destinatario de una notificación (tabla `notification_recipients`).
 * Resultado del fan-out: cada fila vincula una notificación con un
 * usuario concreto (y opcionalmente su membresía en el tenant).
 */
@Entity({ name: 'notification_recipients' })
@ObjectType()
export class NotificationRecipient {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'notification_id', type: 'bigint' })
  @HideField()
  notificationId: number;

  /** Notificación a la que pertenece el destinatario. */
  @ManyToOne(() => Notification, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'notification_id' })
  @Field(() => Notification)
  notification: Relation<Notification>;

  @Column({ name: 'user_id', type: 'bigint' })
  @HideField()
  userId: number;

  /** Usuario destinatario. */
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  @Field(() => User)
  user: Relation<User>;

  @Column({ name: 'user_tenant_id', type: 'bigint', nullable: true })
  @HideField()
  userTenantId?: number;

  /** Membresía usuario-tenant del destinatario. */
  @ManyToOne(() => UserTenant, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'user_tenant_id' })
  @Field(() => UserTenant, { nullable: true })
  userTenant?: Relation<UserTenant>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
