import { ObjectType, Field, HideField } from '@nestjs/graphql';
import {
  Entity,
  PrimaryColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  type Relation,
} from 'typeorm';
import { Role } from './role.entity';
import { Permission } from './permission.entity';

/** Tabla puente rol ↔ permiso (PK compuesta). */
@Entity({ name: 'role_permissions' })
@ObjectType()
export class RolePermission {
  @PrimaryColumn({ name: 'role_id', type: 'bigint' })
  @HideField()
  roleId: number;

  @PrimaryColumn({ name: 'permission_id', type: 'bigint' })
  @HideField()
  permissionId: number;

  @ManyToOne(() => Role, (role) => role.rolePermissions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'role_id' })
  @Field(() => Role)
  role: Relation<Role>;

  @ManyToOne(() => Permission, (permission) => permission.rolePermissions, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'permission_id' })
  @Field(() => Permission)
  permission: Relation<Permission>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
