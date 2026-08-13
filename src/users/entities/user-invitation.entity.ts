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
import { User } from './user.entity';
import { Role } from '../../roles/entities/role.entity';
import { Store } from '../../stores/entities/store.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';

/**
 * Invitación de un usuario a una tienda/sucursal con un rol determinado.
 * El token se guarda hasheado; la invitación expira o se marca como aceptada.
 */
@Entity({ name: 'user_invitations' })
@ObjectType()
export class UserInvitation {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint', nullable: true })
  @HideField()
  storeId?: number;

  @ManyToOne(() => Store, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store, { nullable: true })
  store?: Relation<Store>;

  @Column({ name: 'store_branch_id', type: 'bigint', nullable: true })
  @HideField()
  storeBranchId?: number;

  @ManyToOne(() => StoreBranch, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_branch_id' })
  @Field(() => StoreBranch, { nullable: true })
  storeBranch?: Relation<StoreBranch>;

  @Column({ type: 'varchar', length: 255 })
  @Field(() => String)
  email: string;

  @Column({ name: 'role_id', type: 'bigint', nullable: true })
  @HideField()
  roleId?: number;

  @ManyToOne(() => Role, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'role_id' })
  @Field(() => Role, { nullable: true })
  role?: Relation<Role>;

  @Column({ name: 'token_hash', type: 'varchar', length: 255, unique: true })
  @HideField()
  tokenHash: string;

  @Column({ name: 'invited_by', type: 'bigint' })
  @HideField()
  invitedBy: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'invited_by' })
  @Field(() => User)
  invitedByUser: Relation<User>;

  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  expiresAt?: Date;

  @Column({ name: 'accepted_at', type: 'timestamptz', nullable: true })
  @Field(() => Date, { nullable: true })
  acceptedAt?: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
