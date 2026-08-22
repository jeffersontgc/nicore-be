import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { ReqInfo } from '../../audit/decorators/request-info.decorator';
import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import { UpdateStoreBrandingInput } from '../dto/update-store-branding.input';
import { StoreBranding } from '../entities/store-branding.entity';
import { StoreBrandingService } from '../services/store-branding.service';

/**
 * La apariencia de la tienda.
 *
 * **Leer no pide dueño; escribir sí.** Con estos colores se pinta cada pantalla
 * —el mostrador incluido, que abre un vendedor—, así que exigir dueño para
 * leerlos dejaría la aplicación sin marca para todo el mundo menos uno. Elegir
 * los colores, en cambio, es una decisión del negocio.
 */
@Resolver(() => StoreBranding)
@UseGuards(GqlAuthGuard, TenantGuard)
export class StoreBrandingResolver {
  constructor(private readonly branding: StoreBrandingService) {}

  /** Los colores y la tipografía. La crea con los de Nicore si no existe. */
  @Query(() => StoreBranding, { name: 'storeBranding' })
  storeBranding(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
  ): Promise<StoreBranding> {
    return this.branding.find(scope, storeUuid);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  updateStoreBranding(
    @Args('input') input: UpdateStoreBrandingInput,
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.branding.update(input, scope, user.id, request);
  }

  /** Vuelve a los colores y la tipografía de Nicore. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  resetStoreBranding(
    @Args('storeUuid', { type: () => String }) storeUuid: string,
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.branding.reset(scope, storeUuid, user.id, request);
  }
}
