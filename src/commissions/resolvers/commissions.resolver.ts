import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { FetchCommissionEntriesArgs } from '../dto/fetch-commission-entries.args';
import { CommissionEntry } from '../entities/commission-entry.entity';
import { CommissionPlan } from '../entities/commission-plan.entity';
import { CommissionEntriesPaginated } from '../models/commissions';
import { CommissionsService } from '../services/commissions.service';

/**
 * Resolver de comisiones.
 * Solo queries de lectura; el identificador público siempre es uuid.
 */
@Resolver(() => CommissionEntry)
export class CommissionsResolver {
  constructor(private readonly commissionsService: CommissionsService) {}

  /** Listado paginado de asientos de comisión. */
  @UseGuards(GqlAuthGuard)
  @Query(() => CommissionEntriesPaginated, { name: 'commissionEntries' })
  commissionEntries(
    @Args() args: FetchCommissionEntriesArgs,
  ): Promise<CommissionEntriesPaginated> {
    return this.commissionsService.findAll(args);
  }

  /** Listado de planes de comisiones (opcionalmente por tienda). */
  @UseGuards(GqlAuthGuard)
  @Query(() => [CommissionPlan], { name: 'commissionPlans' })
  commissionPlans(
    @Args('storeUuid', { nullable: true }) storeUuid?: string,
  ): Promise<CommissionPlan[]> {
    return this.commissionsService.findAllPlans(storeUuid);
  }

  /** Obtiene un plan de comisiones por uuid. */
  @UseGuards(GqlAuthGuard)
  @Query(() => CommissionPlan, { name: 'commissionPlan' })
  commissionPlan(@Args('uuid') uuid: string): Promise<CommissionPlan> {
    return this.commissionsService.findOne(uuid);
  }
}
