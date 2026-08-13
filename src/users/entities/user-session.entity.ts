import { ObjectType, Field, HideField } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  type Relation,
} from 'typeorm';
import { SessionStatus } from '../../utils/enums';
import { User } from './user.entity';

/**
 * Sesión de usuario. Guarda el hash del refresh token para poder revocarlo
 * (logout, cambio de contraseña, robo de token) y auditar dispositivos.
 */
@Entity({ name: 'user_sessions' })
@ObjectType()
export class UserSession {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'user_id', type: 'bigint' })
  @HideField()
  userId: number;

  @ManyToOne(() => User, (user) => user.sessions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  @Field(() => User)
  user: Relation<User>;

  @Column({
    name: 'refresh_token_hash',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @HideField()
  refreshTokenHash?: string;

  @Column({ name: 'ip_address', type: 'varchar', length: 64, nullable: true })
  @Field(() => String, { nullable: true })
  ipAddress?: string;

  @Column({ name: 'user_agent', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  userAgent?: string;

  @Column({ name: 'device_name', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  deviceName?: string;

  @Column({
    type: 'enum',
    enum: SessionStatus,
    enumName: 'session_status',
    default: SessionStatus.ACTIVE,
  })
  @Field(() => SessionStatus)
  status: SessionStatus;

  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  expiresAt?: Date;

  @Column({ name: 'last_used_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  lastUsedAt?: Date;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  revokedAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
