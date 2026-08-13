import { ObjectType, Field, HideField } from '@nestjs/graphql';
import {
  Entity,
  PrimaryColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  type Relation,
} from 'typeorm';
import { UserTenant } from './user-tenant.entity';
import { Store } from '../../stores/entities/store.entity';

/** Tabla puente: tiendas a las que tiene acceso una membresía (tenant). */
@Entity({ name: 'users_tenants_stores' })
@ObjectType()
export class UserTenantStore {
  @PrimaryColumn({ name: 'user_tenant_id', type: 'bigint' })
  @HideField()
  userTenantId: number;

  @PrimaryColumn({ name: 'store_id', type: 'bigint' })
  @HideField()
  storeId: number;

  @ManyToOne(() => UserTenant, (ut) => ut.tenantStores, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_tenant_id' })
  @Field(() => UserTenant)
  userTenant: Relation<UserTenant>;

  @ManyToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store)
  store: Relation<Store>;

  @Column({ name: 'is_default', type: 'boolean', default: false })
  @Field(() => Boolean)
  isDefault: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
