import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchStoresArgs } from '../dto/fetch-stores.args';
import { BusinessType } from '../entities/business-type.entity';
import { Store } from '../entities/store.entity';
import { StoreBranch } from '../entities/store-branch.entity';
import { StoresPaginated } from '../models/stores';
import { StoresService } from '../services/stores.service';

/**
 * Resolver de consultas del módulo de tiendas.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => Store)
@UseGuards(GqlAuthGuard, TenantGuard)
export class StoresResolver {
  constructor(private readonly storesService: StoresService) {}

  /** Listado paginado de tiendas. */
  @Query(() => StoresPaginated, { name: 'stores' })
  stores(@Tenant() scope: TenantScope, @Args() args: FetchStoresArgs) {
    return this.storesService.findAll(scope, args);
  }

  /** Tienda por UUID público. */
  @Query(() => Store, { name: 'store' })
  store(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
  ) {
    return this.storesService.findOne(scope, uuid);
  }

  /**
   * Listado simple de tipos de negocio.
   *
   * Es un catálogo global, no pertenece a ninguna tienda: no recibe alcance
   * porque no hay nada que acotar.
   */
  @Query(() => [BusinessType], { name: 'businessTypes' })
  businessTypes() {
    return this.storesService.findAllBusinessTypes();
  }

  /**
   * Sucursales de una tienda por UUID de la tienda.
   *
   * El `storeUuid` sigue declarado porque es el argumento que lee TenantGuard
   * para verificarlo; una vez verificado, el alcance ya trae esa tienda y el
   * servicio filtra por él.
   */
  @Query(() => [StoreBranch], { name: 'storeBranches' })
  storeBranches(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
  ) {
    return this.storesService.findBranchesByStore(scope);
  }
}
