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
import { Notification } from './notification.entity';

/**
 * Bandeja de notificaciones del usuario (tabla `user_notifications`).
 * Estado de lectura y archivado de cada notificación para un usuario
 * concreto. Único por (`user_id`, `notification_id`).
 */
@Entity({ name: 'user_notifications' })
@ObjectType()
export class UserNotification {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ name: 'notification_id', type: 'bigint' })
  @HideField()
  notificationId: number;

  /** Notificación referenciada en la bandeja. */
  @ManyToOne(() => Notification, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'notification_id' })
  @Field(() => Notification)
  notification: Relation<Notification>;

  @Column({ name: 'user_id', type: 'bigint' })
  @HideField()
  userId: number;

  /** Usuario dueño de la bandeja. */
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  @Field(() => User)
  user: Relation<User>;

  /** Indica si el usuario ya leyó la notificación. */
  @Column({ name: 'is_read', type: 'boolean', default: false })
  @Field(() => Boolean)
  isRead: boolean;

  /** Fecha en que el usuario leyó la notificación. */
  @Column({ name: 'read_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  readAt?: Date;

  /** Indica si el usuario archivó la notificación. */
  @Column({ name: 'is_archived', type: 'boolean', default: false })
  @Field(() => Boolean)
  isArchived: boolean;

  /** Fecha en que el usuario archivó la notificación. */
  @Column({ name: 'archived_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  archivedAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
