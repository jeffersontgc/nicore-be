import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchDeliveriesArgs } from '../dto/fetch-deliveries.args';
import { Delivery } from '../entities/delivery.entity';
import { DeliveriesPaginated } from '../models/deliveries';
import { DeliveriesService } from '../services/deliveries.service';

/**
 * Resolver de entregas.
 * Solo queries de lectura; el identificador público siempre es uuid.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => Delivery)
@UseGuards(GqlAuthGuard, TenantGuard)
export class DeliveriesResolver {
  constructor(private readonly deliveriesService: DeliveriesService) {}

  /** Listado paginado de entregas. */
  @Query(() => DeliveriesPaginated, { name: 'deliveries' })
  deliveries(
    @Tenant() scope: TenantScope,
    @Args() args: FetchDeliveriesArgs,
  ): Promise<DeliveriesPaginated> {
    return this.deliveriesService.findAll(scope, args);
  }

  /** Obtiene una entrega por uuid. */
  @Query(() => Delivery, { name: 'delivery' })
  delivery(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<Delivery> {
    return this.deliveriesService.findOne(scope, uuid);
  }
}
