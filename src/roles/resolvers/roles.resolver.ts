import { Resolver, Query, Args } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { Role } from '../entities/role.entity';
import { Permission } from '../entities/permission.entity';
import { RolesService } from '../services/roles.service';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';

@Resolver(() => Role)
export class RolesResolver {
  constructor(private readonly rolesService: RolesService) {}

  @Query(() => [Role], { name: 'roles' })
  @UseGuards(GqlAuthGuard)
  findAll() {
    return this.rolesService.findAll();
  }

  @Query(() => Role, { name: 'role' })
  @UseGuards(GqlAuthGuard)
  findOne(@Args('uuid', { type: () => String }) uuid: string) {
    return this.rolesService.findOne(uuid);
  }

  @Query(() => [Permission], { name: 'permissions' })
  @UseGuards(GqlAuthGuard)
  findAllPermissions() {
    return this.rolesService.findAllPermissions();
  }
}
