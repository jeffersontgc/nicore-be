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
import { DeviceKind } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { ReportDeviceInput, SaveStoreDeviceInput } from '../dto/device.input';
import { DeviceModel } from '../entities/device-model.entity';
import { DeviceReport } from '../entities/device-report.entity';
import { StoreDevice } from '../entities/store-device.entity';
import { DevicesService } from '../services/devices.service';

/**
 * Los aparatos del mostrador, del lado de la tienda.
 *
 * **Leer no pide dueño; escribir sí.** Quién es la impresora predeterminada lo
 * necesita saber el punto de venta para cobrar, y ahí quien está parado es un
 * vendedor. Emparejar y quitar sí queda en el dueño.
 *
 * El emparejamiento de verdad no pasa por acá: lo hace el proceso nativo. Estas
 * operaciones guardan **qué hay y qué pasó**. Ver docs/devices.md.
 */
@Resolver(() => StoreDevice)
@UseGuards(GqlAuthGuard, TenantGuard)
export class DevicesResolver {
  constructor(private readonly devices: DevicesService) {}

  // ─── El catálogo ──────────────────────────────────────────────────────────

  /**
   * El hardware que Nicore sabe manejar.
   *
   * No lleva `storeUuid`: es el mismo catálogo para todas las tiendas.
   */
  @Query(() => [DeviceModel], { name: 'deviceCatalog' })
  deviceCatalog(
    @Args('kind', { type: () => DeviceKind, nullable: true }) kind?: DeviceKind,
    @Args('search', { type: () => String, nullable: true }) search?: string,
  ): Promise<DeviceModel[]> {
    return this.devices.catalog({ kind, search });
  }

  /**
   * Qué modelos se parecen a lo que encontró el sistema.
   *
   * Las pistas las manda el puente nativo: el nombre que anuncia el aparato por
   * Bluetooth, su `VID:PID` de USB. Es lo que hace que emparejar sea elegir de
   * una lista corta en vez de escribir la marca a mano.
   */
  @Query(() => [DeviceModel], { name: 'identifyDevice' })
  identifyDevice(
    @Args('hints', { type: () => [String] }) hints: string[],
  ): Promise<DeviceModel[]> {
    return this.devices.identify(hints);
  }

  // ─── Los aparatos de la tienda ────────────────────────────────────────────

  @Query(() => [StoreDevice], { name: 'storeDevices' })
  storeDevices(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
  ): Promise<StoreDevice[]> {
    return this.devices.storeDevices(scope, storeUuid);
  }

  @Query(() => [DeviceReport], { name: 'storeDeviceReports' })
  storeDeviceReports(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
  ): Promise<DeviceReport[]> {
    return this.devices.storeReports(scope, storeUuid);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  saveStoreDevice(
    @Args('input') input: SaveStoreDeviceInput,
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.devices.saveDevice(input, scope, user.id, request);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  removeStoreDevice(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.devices.removeDevice(scope, storeUuid, uuid, user.id, request);
  }

  /**
   * Deja constancia de una prueba.
   *
   * **No lleva `StoreOwnerGuard`**: probar la impresora es lo primero que hace
   * un cajero cuando el ticket no sale, y no puede depender de que el dueño
   * esté. No cambia configuración, solo anota si respondió.
   */
  @Mutation(() => SuccessResponse)
  recordDeviceProbe(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('ok', { type: () => Boolean }) ok: boolean,
    @Args('error', { type: () => String, nullable: true }) error?: string,
  ): Promise<SuccessResponse> {
    return this.devices.recordProbe(scope, storeUuid, uuid, ok, error);
  }

  /**
   * Reportar un aparato que no funcionó.
   *
   * Tampoco pide dueño, y por lo mismo: quien se topa con el problema es quien
   * está cobrando. Pedirle que espere al dueño para avisar es asegurarse de que
   * el aviso no llegue nunca.
   */
  @Mutation(() => SuccessResponse)
  reportDeviceProblem(
    @Args('input') input: ReportDeviceInput,
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.devices.report(input, scope, user.id, request);
  }
}
