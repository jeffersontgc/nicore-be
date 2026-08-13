import { ObjectType, Field, HideField } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  type Relation,
} from 'typeorm';
import { RolePermission } from './role-permission.entity';

/**
 * Permiso atómico del sistema, identificado por `code` (ej. products.create).
 * `module` y `action` permiten agrupar y filtrar permisos.
 */
@Entity({ name: 'permissions' })
@ObjectType()
export class Permission {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ type: 'varchar', length: 150, unique: true })
  @Field(() => String)
  code: string;

  @Column({ type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  @Column({ type: 'varchar', length: 100 })
  @Field(() => String)
  module: string;

  @Column({ type: 'varchar', length: 100 })
  @Field(() => String)
  action: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;

  @OneToMany(() => RolePermission, (rp) => rp.permission)
  @HideField()
  rolePermissions?: Relation<RolePermission[]>;
}
