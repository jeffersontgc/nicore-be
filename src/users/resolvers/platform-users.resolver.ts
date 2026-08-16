import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { PlatformAdminGuard } from '../../auth/guards/platform-admin.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { SuccessResponse } from '../../utils/models/success';
import {
  CreatePlatformUserInput,
  FetchPlatformUsersArgs,
  SetPlatformUserActiveInput,
} from '../dto/platform-users.input';
import {
  PlatformUserRow,
  PlatformUsersPaginated,
} from '../models/platform-users';
import { PlatformUsersService } from '../services/platform-users.service';

/**
 * Personal de plataforma.
 *
 * Existe para no depender del seeder cuando haya alguien más que el
 * superadministrador inicial. Va detrás de `PlatformAdminGuard`: solo alguien
 * de plataforma da de alta a otro.
 */
@Resolver(() => PlatformUserRow)
@UseGuards(GqlAuthGuard, PlatformAdminGuard)
export class PlatformUsersResolver {
  constructor(private readonly usersService: PlatformUsersService) {}

  @Query(() => PlatformUsersPaginated, { name: 'platformUsers' })
  findAll(@Args() args: FetchPlatformUsersArgs) {
    return this.usersService.findAll(args);
  }

  /** Alta de alguien de Nicore, con su membresía SYSTEM. */
  @Mutation(() => SuccessResponse)
  createPlatformUser(
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreatePlatformUserInput,
  ): Promise<SuccessResponse> {
    return this.usersService.create(input, user.id);
  }

  /** Activa o desactiva una cuenta. No borra: la auditoría la referencia. */
  @Mutation(() => SuccessResponse)
  setPlatformUserActive(
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: SetPlatformUserActiveInput,
  ): Promise<SuccessResponse> {
    return this.usersService.setActive(input, user.id);
  }
}
