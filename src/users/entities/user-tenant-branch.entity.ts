import { ObjectType, Field, HideField } from '@nestjs/graphql';
import {
  Entity,
  PrimaryColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  type Relation,
} from 'typeorm';
import { UserTenant } from './user-tenant.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';

/** Tabla puente: sucursales a las que tiene acceso una membresía (tenant). */
@Entity({ name: 'users_tenants_branches' })
@ObjectType()
export class UserTenantBranch {
  @PrimaryColumn({ name: 'user_tenant_id', type: 'bigint' })
  @HideField()
  userTenantId: number;

  @PrimaryColumn({ name: 'store_branch_id', type: 'bigint' })
  @HideField()
  storeBranchId: number;

  @ManyToOne(() => UserTenant, (ut) => ut.tenantBranches, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'user_tenant_id' })
  @Field(() => UserTenant)
  userTenant: Relation<UserTenant>;

  @ManyToOne(() => StoreBranch, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch)
  storeBranch: Relation<StoreBranch>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
