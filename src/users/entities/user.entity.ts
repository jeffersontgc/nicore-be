import { ObjectType, Field, HideField } from '@nestjs/graphql';
import { ApiProperty } from '@nestjs/swagger';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  OneToMany,
  type Relation,
} from 'typeorm';
import { UserStatus } from '../../utils/enums';
import { UserSession } from './user-session.entity';
import { UserTenant } from './user-tenant.entity';

/**
 * Usuario global de la plataforma. Un usuario puede pertenecer a uno o varios
 * tenants (users_tenants) y a través de ellos acceder a tiendas y sucursales.
 */
@Entity({ name: 'users' })
@ObjectType()
export class User {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @ApiProperty({ description: 'Identificador único UUID del usuario' })
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  firstname?: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  lastname?: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  @Field(() => String)
  email: string;

  @Column({ type: 'varchar', length: 30, nullable: true })
  @Field(() => String, { nullable: true })
  phone?: string;

  @Column({
    name: 'password_hash',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  @HideField()
  passwordHash?: string;

  @Column({
    name: 'identity_document',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  identityDocument?: string;

  @Column({
    name: 'profile_picture',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  profilePicture?: string;

  @Column({
    type: 'enum',
    enum: UserStatus,
    enumName: 'user_status',
    default: UserStatus.ACTIVE,
  })
  @Field(() => UserStatus)
  status: UserStatus;

  @Column({ name: 'email_verified_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  emailVerifiedAt?: Date;

  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  lastLoginAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  @HideField()
  deletedAt?: Date;

  // ─── Relaciones inversas ────────────────────────────────────────────────────

  @OneToMany(() => UserSession, (session) => session.user)
  @HideField()
  sessions?: Relation<UserSession[]>;

  @OneToMany(() => UserTenant, (tenant) => tenant.user)
  @HideField()
  tenants?: Relation<UserTenant[]>;
}
