import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { ReqInfo } from '../../audit/decorators/request-info.decorator';
import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import { BranchesService } from '../services/branches.service';
import {
  CreateBranchInput,
  SetBranchStatusInput,
  SetMainBranchInput,
  UpdateBranchInput,
  UpdateBranchSettingsInput,
} from '../dto/branch.input';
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
  constructor(
    private readonly storesService: StoresService,
    private readonly branchesService: BranchesService,
  ) {}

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

  /**
   * Mis sucursales, con su configuración.
   *
   * Existe además de `storeBranches` porque no obliga a mandar el `storeUuid`
   * —la sesión ya sabe cuál es su tienda— y porque trae la configuración
   * anidada: la pantalla de sucursales las necesita juntas y pedirlas aparte
   * serían dos viajes por sucursal.
   */
  @Query(() => [StoreBranch], { name: 'myBranches' })
  myBranches(@Tenant() scope: TenantScope) {
    return this.branchesService.findAll(scope);
  }

  @Query(() => StoreBranch, { name: 'branch' })
  branch(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
  ) {
    return this.branchesService.findOne(scope, uuid);
  }

  // ─── Sucursales ─────────────────────────────────────────────────────────────
  //
  // Todas llevan `StoreOwnerGuard`: abrir, cerrar o reconfigurar una sucursal
  // cambia dónde y cómo se factura, y eso no es cosa de un vendedor.

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  createBranch(
    @Args('input') input: CreateBranchInput,
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.branchesService.create(input, scope, user.id, request);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  updateBranch(
    @Args('input') input: UpdateBranchInput,
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.branchesService.update(input, scope, user.id, request);
  }

  /** Cierra o reabre una sucursal. No borra: el histórico sigue colgando. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  setBranchStatus(
    @Args('input') input: SetBranchStatusInput,
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.branchesService.setStatus(input, scope, user.id, request);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  setMainBranch(
    @Args('input') input: SetMainBranchInput,
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.branchesService.setMain(input, scope, user.id, request);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  updateBranchSettings(
    @Args('input') input: UpdateBranchSettingsInput,
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.branchesService.updateSettings(input, scope, user.id, request);
  }
}
