import { UseGuards } from '@nestjs/common';
import {
  Args,
  Mutation,
  ObjectType,
  Field,
  Int,
  Query,
  Resolver,
} from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import {
  FetchDeliveriesViewArgs,
  FetchDeliverySummaryArgs,
} from '../dto/fetch-delivery-views.args';
import {
  AdvanceDeliveryInput,
  AssignCourierInput,
  CollectDeliveryInput,
  CreateDeliveryInput,
  RescheduleDeliveryInput,
  UpdateDeliveryInput,
} from '../dto/delivery.input';
import {
  DeliveriesView,
  DeliveryDetail,
  DeliverySummary,
} from '../models/delivery-views';
import { DeliveriesWriteService } from '../services/deliveries-write.service';
import { DeliveryViewsService } from '../services/delivery-views.service';

/** Alguien que puede llevar entregas, con lo que ya lleva encima. */
@ObjectType()
export class CourierOption {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  /** Cuántas tiene abiertas. Es lo que evita cargarle diez al mismo. */
  @Field(() => Int) openCount: number;
}

/**
 * Las pantallas de reparto.
 *
 * **Todo el recorrido lo maneja cualquiera de la tienda.** Preparar, marcar la
 * salida, entregar y cobrar contra entrega es el trabajo del día: quien está en
 * el mostrador o en la moto es quien tiene que poder registrarlo, y hacerlo
 * esperar al dueño termina con el reparto anotado en un papel.
 *
 * **Cancelar sí es del dueño.** Es la única acción que tira una entrega a la
 * basura sin que la mercadería llegue a ninguna parte, y por eso `cancelDelivery`
 * está aparte de `advanceDelivery` en vez de ser otro estado más del recorrido.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard)
export class DeliveryViewsResolver {
  constructor(
    private readonly views: DeliveryViewsService,
    private readonly write: DeliveriesWriteService,
  ) {}

  // ─── Lectura ──────────────────────────────────────────────────────────────

  /** La pizarra de reparto, con todos sus filtros. */
  @Query(() => DeliveriesView, { name: 'deliveriesBoard' })
  deliveriesBoard(
    @Tenant() scope: TenantScope,
    @Args() args: FetchDeliveriesViewArgs,
  ): Promise<DeliveriesView> {
    return this.views.findAll(scope, args);
  }

  /**
   * La ficha: artículos, línea de tiempo y los pasos que sí se pueden dar.
   *
   * El `storeUuid` no lo lee este método —lo lee `TenantGuard` de los
   * argumentos—, pero tiene que estar declarado: un argumento que el esquema no
   * conoce se rechaza con un 400 antes de llegar al guard.
   */
  @Query(() => DeliveryDetail, { name: 'deliveryDetail' })
  deliveryDetail(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<DeliveryDetail> {
    return this.views.findOne(scope, uuid);
  }

  /** Cómo va el reparto y cómo va cada repartidor. */
  @Query(() => DeliverySummary, { name: 'deliverySummary' })
  deliverySummary(
    @Tenant() scope: TenantScope,
    @Args() args: FetchDeliverySummaryArgs,
  ): Promise<DeliverySummary> {
    return this.views.findSummary(scope, args);
  }

  /** Quiénes pueden llevar entregas. */
  @Query(() => [CourierOption], { name: 'deliveryCouriers' })
  deliveryCouriers(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<CourierOption[]> {
    return this.views.findCouriers(scope);
  }

  /** Las ciudades que ya aparecen en el reparto, para armar ruta. */
  @Query(() => [String], { name: 'deliveryCities' })
  deliveryCities(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<string[]> {
    return this.views.findCities(scope);
  }

  // ─── Escritura ────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  createDelivery(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreateDeliveryInput,
  ): Promise<SuccessResponse> {
    return this.write.create(scope, Number(user.id), input);
  }

  @Mutation(() => SuccessResponse)
  updateDelivery(
    @Tenant() scope: TenantScope,
    @Args('input') input: UpdateDeliveryInput,
  ): Promise<SuccessResponse> {
    return this.write.update(scope, input);
  }

  /** Mueve la entrega al siguiente estado del recorrido. */
  @Mutation(() => SuccessResponse)
  advanceDelivery(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: AdvanceDeliveryInput,
  ): Promise<SuccessResponse> {
    return this.write.advance(scope, Number(user.id), input);
  }

  /**
   * Cancelar la entrega. Es del dueño y exige motivo.
   *
   * Va por su propia mutación aunque por dentro sea el mismo recorrido: así el
   * guard cae solo sobre ella. Metida dentro de `advanceDelivery` habría que
   * comprobar el rol a mano mirando el estado pedido, y esa es la clase de
   * comprobación que un día se olvida.
   */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  cancelDelivery(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('reason', { type: () => String }) reason: string,
  ): Promise<SuccessResponse> {
    return this.write.advance(scope, Number(user.id), {
      storeUuid,
      uuid,
      status: 'CANCELLED',
      reason,
    });
  }

  @Mutation(() => SuccessResponse)
  assignDeliveryCourier(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: AssignCourierInput,
  ): Promise<SuccessResponse> {
    return this.write.assignCourier(scope, Number(user.id), input);
  }

  @Mutation(() => SuccessResponse)
  rescheduleDelivery(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: RescheduleDeliveryInput,
  ): Promise<SuccessResponse> {
    return this.write.reschedule(scope, Number(user.id), input);
  }

  /** El repartidor volvió con la plata del contra entrega. */
  @Mutation(() => SuccessResponse)
  collectDelivery(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CollectDeliveryInput,
  ): Promise<SuccessResponse> {
    return this.write.collect(scope, Number(user.id), input);
  }
}
