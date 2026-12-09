import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import {
  ReqInfo,
  type RequestInfo,
} from '../../audit/decorators/request-info.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { PlatformAdminGuard } from '../../auth/guards/platform-admin.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { SuccessResponse } from '../../utils/models/success';
import { CreateStoreInput } from '../dto/create-store.input';
import { FetchPlatformStoresArgs } from '../dto/fetch-platform-stores.args';
import {
  PlatformStoreRow,
  PlatformStoresPaginated,
} from '../models/platform-stores';
import { PlatformStoresService } from '../services/platform-stores.service';

/**
 * Administración de tiendas desde el console.
 *
 * Va detrás de `PlatformAdminGuard` a nivel de clase, no método a método: aquí
 * no hay ni una operación que un dueño de tienda deba poder invocar, y ponerlo
 * arriba hace que un resolver nuevo nazca protegido en vez de depender de que
 * alguien se acuerde de marcarlo.
 *
 * Es un resolver aparte de `StoresResolver` —que acota por `TenantScope`—
 * porque son dos preguntas distintas sobre la misma tabla: "mis tiendas" y
 * "todas las tiendas". Ver `docs/plans-and-billing.md`, sección 8.
 */
@Resolver(() => PlatformStoreRow)
@UseGuards(GqlAuthGuard, PlatformAdminGuard)
export class PlatformStoresResolver {
  constructor(private readonly platformStoresService: PlatformStoresService) {}

  /** Listado de todas las tiendas, con búsqueda y filtros. */
  @Query(() => PlatformStoresPaginated, { name: 'platformStores' })
  platformStores(@Args() args: FetchPlatformStoresArgs) {
    return this.platformStoresService.findAll(args);
  }

  /** Detalle de una tienda por su uuid público. */
  @Query(() => PlatformStoreRow, { name: 'platformStore' })
  platformStore(@Args('uuid', { type: () => String }) uuid: string) {
    return this.platformStoresService.findOne(uuid);
  }

  /**
   * Alta de una tienda: dueño, tienda, sucursal, ajustes, suscripción y los
   * módulos de su giro, en una sola transacción.
   */
  @Mutation(() => SuccessResponse)
  createStore(
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
    @Args('input') input: CreateStoreInput,
  ): Promise<SuccessResponse> {
    return this.platformStoresService.create(input, user.id, request);
  }

  /**
   * Enciende o apaga el cobro de IVA. Encenderlo fija el régimen en GENERAL.
   */
  @Mutation(() => SuccessResponse)
  setPlatformStoreTaxEnabled(
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
    @Args('taxEnabled', { type: () => Boolean }) taxEnabled: boolean,
  ): Promise<SuccessResponse> {
    return this.platformStoresService.setTaxEnabled(
      storeUuid,
      taxEnabled,
      user.id,
      request,
    );
  }
}
