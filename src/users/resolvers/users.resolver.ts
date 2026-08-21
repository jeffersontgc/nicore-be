import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';

import { User } from '../entities/user.entity';
import { UserTenant } from '../entities/user-tenant.entity';
import { UsersService } from '../services/users.service';
import { StoreAccessService } from '../services/store-access.service';
import { StoreUsersViewsService } from '../services/store-users-views.service';
import { StoreUsersView } from '../models/store-user-views';
import { FetchStoreUsersArgs } from '../dto/fetch-store-users.args';
import { SetStoreUserAccessInput } from '../dto/set-store-user-access.input';
import { UpdateMyProfileInput } from '../dto/update-my-profile.input';
import { ReqInfo } from '../../audit/decorators/request-info.decorator';
import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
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
  constructor(
    private readonly usersService: UsersService,
    private readonly storeUsersViews: StoreUsersViewsService,
    private readonly storeAccess: StoreAccessService,
  ) {}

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

  // ─── Quién puede entrar a la tienda ─────────────────────────────────────────

  /**
   * Los usuarios **de esta tienda**.
   *
   * Sustituye a `users` y `user`, que iban solo detrás de `GqlAuthGuard` y no
   * acotaban por tienda: cualquier sesión válida —el token de una vendedora
   * incluido— listaba las cuentas de todos los negocios de la plataforma y el
   * correo del superadministrador. Se comprobó con un token de vendedora antes
   * de quitarlas. Quien necesita el listado global es el console, y para eso
   * tiene `platformUsers` detrás de `PlatformAdminGuard`.
   *
   * Solo el dueño: saber quién más entra a la tienda no es cosa de un vendedor.
   */
  @Query(() => StoreUsersView, { name: 'storeUsersView' })
  @UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
  storeUsersView(
    @Tenant() scope: TenantScope,
    @Args() args: FetchStoreUsersArgs,
  ): Promise<StoreUsersView> {
    return this.storeUsersViews.findAll(scope, args);
  }

  /** Da o quita el acceso a la tienda. La cuenta y el expediente no se tocan. */
  @Mutation(() => SuccessResponse)
  @UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
  setStoreUserAccess(
    @Args('input') input: SetStoreUserAccessInput,
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.storeAccess.setAccess(input, scope, user.id, request);
  }
}
