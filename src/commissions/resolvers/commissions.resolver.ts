import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchCommissionEntriesArgs } from '../dto/fetch-commission-entries.args';
import { CommissionEntry } from '../entities/commission-entry.entity';
import { CommissionPlan } from '../entities/commission-plan.entity';
import { CommissionEntriesPaginated } from '../models/commissions';
import { CommissionsService } from '../services/commissions.service';

/**
 * Resolver de comisiones.
 * Solo queries de lectura; el identificador público siempre es uuid.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => CommissionEntry)
@UseGuards(GqlAuthGuard, TenantGuard)
export class CommissionsResolver {
  constructor(private readonly commissionsService: CommissionsService) {}

  /** Listado paginado de asientos de comisión. */
  @Query(() => CommissionEntriesPaginated, { name: 'commissionEntries' })
  commissionEntries(
    @Tenant() scope: TenantScope,
    @Args() args: FetchCommissionEntriesArgs,
  ): Promise<CommissionEntriesPaginated> {
    return this.commissionsService.findAll(scope, args);
  }

  /**
   * Listado de planes de comisiones.
   *
   * `storeUuid` sigue declarado porque es el argumento que TenantGuard lee para
   * acotar el alcance a una tienda concreta; el cuerpo ya no lo usa.
   */
  @Query(() => [CommissionPlan], { name: 'commissionPlans' })
  commissionPlans(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { nullable: true }) _storeUuid?: string,
  ): Promise<CommissionPlan[]> {
    return this.commissionsService.findAllPlans(scope);
  }

  /** Obtiene un plan de comisiones por uuid. */
  @Query(() => CommissionPlan, { name: 'commissionPlan' })
  commissionPlan(
    @Tenant() scope: TenantScope,
    @Args('uuid') uuid: string,
  ): Promise<CommissionPlan> {
    return this.commissionsService.findOne(scope, uuid);
  }
}
