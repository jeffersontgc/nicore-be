import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';

import { User } from '../entities/user.entity';
import { UserTenant } from '../entities/user-tenant.entity';
import { UsersService } from '../services/users.service';
import { UsersPaginated } from '../models/users';
import { FetchUsersArgs } from '../dto/fetch-users.args';
import { UpdateMyProfileInput } from '../dto/update-my-profile.input';
import { SuccessResponse } from '../../utils/models/success';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { CreateSellerInput } from '../dto/create-seller.input';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';

@Resolver(() => User)
export class UsersResolver {
  constructor(private readonly usersService: UsersService) {}

  // ─── Perfil del usuario autenticado ─────────────────────────────────────────

  @Query(() => User, { name: 'me' })
  @UseGuards(GqlAuthGuard)
  me(@CurrentUser() user: ValidatedUser) {
    return this.usersService.findOne(user.uuid);
  }

  @Query(() => [UserTenant], { name: 'myTenants' })
  @UseGuards(GqlAuthGuard)
  async myTenants(@CurrentUser() user: ValidatedUser) {
    const me = await this.usersService.findOne(user.uuid);
    return this.usersService.findTenantsByUser(me.id);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(GqlAuthGuard)
  updateMyProfile(
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: UpdateMyProfileInput,
  ) {
    return this.usersService.updateMyProfile(user.uuid, input);
  }

  // ─── Personal de la tienda ──────────────────────────────────────────────────

  /**
   * Da de alta un vendedor con su ficha de empleado.
   *
   * Solo el dueño: un vendedor no debe poder crear otros vendedores.
   * TenantGuard verifica además que el `storeUuid` del input sea suyo.
   */
  @Mutation(() => SuccessResponse)
  @UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
  createSeller(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('input') input: CreateSellerInput,
  ): Promise<SuccessResponse> {
    return this.usersService.createSeller(input, scope, user.id);
  }

  // ─── Administración de usuarios ─────────────────────────────────────────────

  @Query(() => UsersPaginated, { name: 'users' })
  @UseGuards(GqlAuthGuard)
  findAll(@Args() args: FetchUsersArgs) {
    return this.usersService.findAll(args);
  }

  @Query(() => User, { name: 'user' })
  @UseGuards(GqlAuthGuard)
  findOne(@Args('uuid', { type: () => String }) uuid: string) {
    return this.usersService.findOne(uuid);
  }
}
