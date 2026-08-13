import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';

import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { Module } from '../entities/module.entity';
import { Plan } from '../entities/plan.entity';
import { StoreSubscription } from '../entities/store-subscription.entity';
import { EffectiveLimit } from '../models/subscriptions';
import { SubscriptionsService } from '../services/subscriptions.service';

/**
 * Resolver de lectura del modelo comercial: qué tiene contratado la tienda y
 * qué le queda habilitado.
 *
 * Solo consultas. Todo lo que sea cambiar planes, encender módulos o ajustar
 * topes es administración de plataforma y vive en rutas propias con su propio
 * guard: una mutación de superadministrador dentro de un resolver de tienda es
 * la excepción que un día falla abierta y deja al cliente activarse lo que no
 * pagó (docs/plans-and-billing.md, secciones 8 y 9).
 *
 * `_storeUuid` existe solo para el esquema: lo lee TenantGuard para verificar
 * la tienda y acotar el alcance. El servicio nunca lo usa directamente.
 */
@Resolver(() => StoreSubscription)
@UseGuards(GqlAuthGuard, TenantGuard)
export class SubscriptionsResolver {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  /** Suscripción de la tienda del alcance. */
  @Query(() => StoreSubscription, { name: 'mySubscription' })
  mySubscription(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<StoreSubscription> {
    return this.subscriptionsService.findSubscription(scope);
  }

  /** Códigos de los módulos habilitados para la tienda del alcance. */
  @Query(() => [String], { name: 'myEnabledModules' })
  myEnabledModules(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<string[]> {
    return this.subscriptionsService.findEnabledModules(scope);
  }

  /** Topes aplicables a la tienda del alcance. Valor nulo = sin tope. */
  @Query(() => [EffectiveLimit], { name: 'myLimits' })
  myLimits(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<EffectiveLimit[]> {
    return this.subscriptionsService.findEnabledLimits(scope);
  }

  /** Catálogo de planes vigentes. */
  @Query(() => [Plan], { name: 'plans' })
  plans(): Promise<Plan[]> {
    return this.subscriptionsService.findAllPlans();
  }

  /** Catálogo de módulos del sistema. */
  @Query(() => [Module], { name: 'modules' })
  modules(): Promise<Module[]> {
    return this.subscriptionsService.findAllModules();
  }
}
