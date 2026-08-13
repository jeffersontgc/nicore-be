import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { FetchDeliveriesArgs } from '../dto/fetch-deliveries.args';
import { Delivery } from '../entities/delivery.entity';
import { DeliveriesPaginated } from '../models/deliveries';
import { DeliveriesService } from '../services/deliveries.service';

/**
 * Resolver de entregas.
 * Solo queries de lectura; el identificador público siempre es uuid.
 */
@Resolver(() => Delivery)
export class DeliveriesResolver {
  constructor(private readonly deliveriesService: DeliveriesService) {}

  /** Listado paginado de entregas. */
  @UseGuards(GqlAuthGuard)
  @Query(() => DeliveriesPaginated, { name: 'deliveries' })
  deliveries(@Args() args: FetchDeliveriesArgs): Promise<DeliveriesPaginated> {
    return this.deliveriesService.findAll(args);
  }

  /** Obtiene una entrega por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => Delivery, { name: 'delivery' })
  delivery(@Args('uuid') uuid: string): Promise<Delivery> {
    return this.deliveriesService.findOne(uuid);
  }
}
