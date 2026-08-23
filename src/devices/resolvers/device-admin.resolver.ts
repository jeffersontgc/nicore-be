import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { ReqInfo } from '../../audit/decorators/request-info.decorator';
import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { PlatformAdminGuard } from '../../auth/guards/platform-admin.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { DeviceKind, DeviceReportStatus } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import {
  ResolveDeviceReportInput,
  SaveDeviceModelInput,
} from '../dto/device.input';
import { DeviceModel } from '../entities/device-model.entity';
import { DeviceReport } from '../entities/device-report.entity';
import { DevicesService } from '../services/devices.service';

/**
 * El soporte de hardware, del lado de Nicore.
 *
 * Es la otra mitad del reporte: la tienda avisa de un aparato que no funciona y
 * acá se ve, se trabaja y se cierra con una nota. Sin esta pantalla, reportar
 * sería echar un papel a un buzón sin fondo.
 *
 * Todo lleva `PlatformAdminGuard`: el catálogo es de la plataforma y una
 * tienda no puede tocarlo.
 */
@Resolver(() => DeviceReport)
@UseGuards(GqlAuthGuard, PlatformAdminGuard)
export class DeviceAdminResolver {
  constructor(private readonly devices: DevicesService) {}

  /** La cola de reportes. Sin estado, salen todos con los abiertos arriba. */
  @Query(() => [DeviceReport], { name: 'deviceReports' })
  deviceReports(
    @Args('status', { type: () => DeviceReportStatus, nullable: true })
    status?: DeviceReportStatus,
  ): Promise<DeviceReport[]> {
    return this.devices.allReports(status);
  }

  /**
   * El catálogo entero, **incluido lo que no se soporta**.
   *
   * La tienda no ve los `UNSUPPORTED` —ofrecer algo que sabemos que no funciona
   * es invitar a perder la tarde—, pero acá hay que verlos para poder cambiar
   * de opinión sobre ellos.
   */
  @Query(() => [DeviceModel], { name: 'deviceModels' })
  deviceModels(
    @Args('kind', { type: () => DeviceKind, nullable: true }) kind?: DeviceKind,
    @Args('search', { type: () => String, nullable: true }) search?: string,
  ): Promise<DeviceModel[]> {
    return this.devices.catalog({ kind, search, includeUnsupported: true });
  }

  @Mutation(() => SuccessResponse)
  resolveDeviceReport(
    @Args('input') input: ResolveDeviceReportInput,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.devices.resolveReport(input, user.id, request);
  }

  @Mutation(() => SuccessResponse)
  saveDeviceModel(
    @Args('input') input: SaveDeviceModelInput,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.devices.saveModel(input, user.id, request);
  }
}
