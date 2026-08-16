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
import {
  SetBusinessTypeActiveInput,
  SetBusinessTypeModulesInput,
  SetModuleActiveInput,
} from '../dto/platform-catalogs.input';
import {
  PlatformBusinessTypeRow,
  PlatformModuleRow,
} from '../models/platform-catalogs';
import { PlatformCatalogsService } from '../services/platform-catalogs.service';

/**
 * Catálogos de plataforma: los módulos del sistema y los giros con su
 * plantilla.
 *
 * Existe aparte de `SubscriptionsResolver` —que responde "qué tiene contratado
 * *esta* tienda"— porque son dos preguntas distintas sobre las mismas tablas.
 * Y va detrás de `PlatformAdminGuard` a nivel de clase: aquí no hay ni una
 * operación que un dueño de tienda deba invocar.
 */
@Resolver(() => PlatformModuleRow)
@UseGuards(GqlAuthGuard, PlatformAdminGuard)
export class PlatformCatalogsResolver {
  constructor(private readonly catalogsService: PlatformCatalogsService) {}

  /** Los módulos del sistema, con cuántas tiendas y giros los usan. */
  @Query(() => [PlatformModuleRow], { name: 'platformModules' })
  platformModules() {
    return this.catalogsService.findModules();
  }

  /** Los giros con su plantilla de módulos. */
  @Query(() => [PlatformBusinessTypeRow], { name: 'platformBusinessTypes' })
  platformBusinessTypes() {
    return this.catalogsService.findBusinessTypes();
  }

  /**
   * Reemplaza la plantilla de un giro.
   *
   * No toca a las tiendas ya dadas de alta: sus módulos se copiaron al
   * crearlas, y ampliar la plantilla no debe regalarle módulos a quien ya
   * compró.
   */
  @Mutation(() => SuccessResponse)
  setBusinessTypeModules(
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
    @Args('input') input: SetBusinessTypeModulesInput,
  ): Promise<SuccessResponse> {
    return this.catalogsService.setBusinessTypeModules(input, user.id, request);
  }

  /** Enciende o apaga un módulo para las altas nuevas. */
  @Mutation(() => SuccessResponse)
  setModuleActive(
    @Args('input') input: SetModuleActiveInput,
  ): Promise<SuccessResponse> {
    return this.catalogsService.setModuleActive(input);
  }

  /** Enciende o apaga un giro para las altas nuevas. */
  @Mutation(() => SuccessResponse)
  setBusinessTypeActive(
    @Args('input') input: SetBusinessTypeActiveInput,
  ): Promise<SuccessResponse> {
    return this.catalogsService.setBusinessTypeActive(input);
  }
}
