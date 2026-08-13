import { ObjectType, Field, HideField } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
  type Relation,
} from 'typeorm';
import { RoleScope } from '../../utils/enums';
import { RolePermission } from './role-permission.entity';

/**
 * Rol del sistema. `scope` distingue roles de plataforma (SYSTEM) de roles
 * de tienda (STORE). Los roles `is_system` no pueden modificarse.
 */
@Entity({ name: 'roles' })
@Index(['code', 'scope'], { unique: true })
@ObjectType()
export class Role {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ type: 'varchar', length: 100 })
  @Field(() => String)
  name: string;

  @Column({ type: 'varchar', length: 100 })
  @Field(() => String)
  code: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  @Column({
    type: 'enum',
    enum: RoleScope,
    enumName: 'role_scope',
    default: RoleScope.STORE,
  })
  @Field(() => RoleScope)
  scope: RoleScope;

  @Column({ name: 'is_system', type: 'boolean', default: false })
  @Field(() => Boolean)
  isSystem: boolean;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;

  @OneToMany(() => RolePermission, (rp) => rp.role)
  @HideField()
  rolePermissions?: Relation<RolePermission[]>;
}
