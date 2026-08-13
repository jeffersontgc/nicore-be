import { ObjectType, Field, HideField } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  type Relation,
} from 'typeorm';
import { UserTenantStatus } from '../../utils/enums';
import { User } from './user.entity';
import { Role } from '../../roles/entities/role.entity';
import { UserTenantStore } from './user-tenant-store.entity';
import { UserTenantBranch } from './user-tenant-branch.entity';

/**
 * Membresía de un usuario en la plataforma como "tenant" (cuenta de negocio).
 * Vincula al usuario con un rol y, a través de las tablas puente, con las
 * tiendas y sucursales a las que tiene acceso.
 */
@Entity({ name: 'users_tenants' })
@ObjectType()
export class UserTenant {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'user_id', type: 'bigint' })
  @HideField()
  userId: number;

  @ManyToOne(() => User, (user) => user.tenants, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  @Field(() => User)
  user: Relation<User>;

  @Column({ name: 'role_id', type: 'bigint' })
  @HideField()
  roleId: number;

  @ManyToOne(() => Role, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'role_id' })
  @Field(() => Role)
  role: Relation<Role>;

  @Column({
    type: 'enum',
    enum: UserTenantStatus,
    enumName: 'user_tenant_status',
    default: UserTenantStatus.ACTIVE,
  })
  @Field(() => UserTenantStatus)
  status: UserTenantStatus;

  @Column({ name: 'is_owner', type: 'boolean', default: false })
  @Field(() => Boolean)
  isOwner: boolean;

  @Column({ name: 'invited_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  invitedAt?: Date;

  @Column({ name: 'joined_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  joinedAt?: Date;

  @Column({ name: 'last_access_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  lastAccessAt?: Date;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  @HideField()
  createdBy?: number;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by' })
  @HideField()
  createdByUser?: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;

  // ─── Relaciones inversas ────────────────────────────────────────────────────

  @OneToMany(() => UserTenantStore, (uts) => uts.userTenant)
  @HideField()
  tenantStores?: Relation<UserTenantStore[]>;

  @OneToMany(() => UserTenantBranch, (utb) => utb.userTenant)
  @HideField()
  tenantBranches?: Relation<UserTenantBranch[]>;
}
