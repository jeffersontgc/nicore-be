import { UseGuards } from '@nestjs/common';
import { Args, Int, Query, Resolver } from '@nestjs/graphql';

import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SearchResults } from '../models/search';
import { SearchService } from '../services/search.service';

/**
 * La búsqueda global.
 *
 * **Sin `StoreOwnerGuard`**: quien más la usa es el cajero buscando un producto
 * con la pistola en la mano. Lo que devuelve son cosas que ya puede ver.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard)
export class SearchResolver {
  constructor(private readonly search: SearchService) {}

  @Query(() => SearchResults, { name: 'globalSearch' })
  globalSearch(
    @Tenant() scope: TenantScope,
    @Args('term', { type: () => String }) term: string,
    @Args('limitPerKind', { type: () => Int, nullable: true })
    limitPerKind?: number,
  ): Promise<SearchResults> {
    return this.search.search(scope, term, limitPerKind ?? 5);
  }
}
