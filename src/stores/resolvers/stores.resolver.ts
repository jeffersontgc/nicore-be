import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { FetchStoresArgs } from '../dto/fetch-stores.args';
import { BusinessType } from '../entities/business-type.entity';
import { Store } from '../entities/store.entity';
import { StoreBranch } from '../entities/store-branch.entity';
import { StoresPaginated } from '../models/stores';
import { StoresService } from '../services/stores.service';

/**
 * Resolver de consultas del módulo de tiendas.
 */
@Resolver(() => Store)
export class StoresResolver {
  constructor(private readonly storesService: StoresService) {}

  /** Listado paginado de tiendas. */
  @UseGuards(GqlAuthGuard)
  @Query(() => StoresPaginated, { name: 'stores' })
  stores(@Args() args: FetchStoresArgs) {
    return this.storesService.findAll(args);
  }

  /** Tienda por UUID público. */
  @UseGuards(GqlAuthGuard)
  @Query(() => Store, { name: 'store' })
  store(@Args('uuid', { type: () => String }) uuid: string) {
    return this.storesService.findOne(uuid);
  }

  /** Listado simple de tipos de negocio. */
  @UseGuards(GqlAuthGuard)
  @Query(() => [BusinessType], { name: 'businessTypes' })
  businessTypes() {
    return this.storesService.findAllBusinessTypes();
  }

  /** Sucursales de una tienda por UUID de la tienda. */
  @UseGuards(GqlAuthGuard)
  @Query(() => [StoreBranch], { name: 'storeBranches' })
  storeBranches(@Args('storeUuid', { type: () => String }) storeUuid: string) {
    return this.storesService.findBranchesByStore(storeUuid);
  }
}
