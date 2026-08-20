import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import {
  AssignPlanInput,
  CommissionPlanInput,
  CommissionRuleInput,
  SettlementInput,
} from '../dto/commission.input';
import {
  FetchCommissionEntriesViewArgs,
  FetchCommissionSummaryArgs,
} from '../dto/fetch-commission-views.args';
import {
  AccrualOutcomeRow,
  CommissionEntriesView,
  CommissionOverview,
  CommissionPlanRow,
  PlanAssignmentRow,
  SettlementRow,
} from '../models/commission-views';
import { CommissionEngineService } from '../services/commission-engine.service';
import { CommissionPlansService } from '../services/commission-plans.service';
import { CommissionSettlementsService } from '../services/commission-settlements.service';
import { CommissionViewsService } from '../services/commission-views.service';

/**
 * Las pantallas de comisiones.
 *
 * **Todo lleva `StoreOwnerGuard`, lectura incluida.** Una lista de comisiones
 * dice cuánto gana cada compañero, y eso no es información que el mostrador
 * necesite para trabajar. Que cada vendedor vea *la suya* es una pantalla
 * distinta y todavía no existe; mientras no exista, la decisión segura es que
 * solo el dueño entre.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
export class CommissionViewsResolver {
  constructor(
    private readonly views: CommissionViewsService,
    private readonly engine: CommissionEngineService,
    private readonly plans: CommissionPlansService,
    private readonly settlements: CommissionSettlementsService,
  ) {}

  // ─── Lectura ────────────────────────────────────────────────────────────────

  /** El resumen por persona, con lo que falta devengar y quién vende sin plan. */
  @Query(() => CommissionOverview, { name: 'commissionOverview' })
  overview(
    @Tenant() scope: TenantScope,
    @Args() args: FetchCommissionSummaryArgs,
  ): Promise<CommissionOverview> {
    return this.views.overview(scope, args);
  }

  /** El listado de comisiones con sus trece filtros. */
  @Query(() => CommissionEntriesView, { name: 'commissionEntriesView' })
  entries(
    @Tenant() scope: TenantScope,
    @Args() args: FetchCommissionEntriesViewArgs,
  ): Promise<CommissionEntriesView> {
    return this.views.entries(scope, args);
  }

  /** Los planes con sus reglas y quién los tiene. */
  @Query(() => [CommissionPlanRow], { name: 'commissionPlansView' })
  plansView(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
    @Args('includeInactive', { type: () => Boolean, nullable: true })
    includeInactive?: boolean,
  ): Promise<CommissionPlanRow[]> {
    return this.views.plans(scope, storeUuid, includeInactive);
  }

  /** Quién tiene qué plan y desde cuándo. */
  @Query(() => [PlanAssignmentRow], { name: 'commissionAssignments' })
  assignments(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
  ): Promise<PlanAssignmentRow[]> {
    return this.views.assignments(scope, storeUuid);
  }

  /** Las liquidaciones, en borrador y pagadas. */
  @Query(() => [SettlementRow], { name: 'commissionSettlements' })
  settlementsView(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
    @Args('employeeUuid', { type: () => String, nullable: true })
    employeeUuid?: string,
  ): Promise<SettlementRow[]> {
    return this.views.settlements(scope, storeUuid, employeeUuid);
  }

  // ─── El motor ───────────────────────────────────────────────────────────────

  /**
   * Calcula lo que se devengó en el rango.
   *
   * Devuelve el detalle por persona y no un "listo": cada empleado corre en su
   * propia transacción, así que si el plan de alguien está mal configurado hay
   * que poder ver de quién se trata mientras el resto sí se calculó.
   */
  @Mutation(() => [AccrualOutcomeRow])
  accrueCommissions(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
    @Args('from', { type: () => String }) from: string,
    @Args('to', { type: () => String }) to: string,
  ): Promise<AccrualOutcomeRow[]> {
    return this.engine.accrue(scope, storeUuid, from, to, user.id);
  }

  // ─── Planes y reglas ────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  saveCommissionPlan(
    @Tenant() scope: TenantScope,
    @Args('input') input: CommissionPlanInput,
  ): Promise<SuccessResponse> {
    return this.plans.savePlan(scope, input);
  }

  @Mutation(() => SuccessResponse)
  saveCommissionRule(
    @Tenant() scope: TenantScope,
    @Args('input') input: CommissionRuleInput,
  ): Promise<SuccessResponse> {
    return this.plans.saveRule(scope, input);
  }

  @Mutation(() => SuccessResponse)
  deactivateCommissionRule(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.plans.deactivateRule(scope, uuid);
  }

  @Mutation(() => SuccessResponse)
  assignCommissionPlan(
    @Tenant() scope: TenantScope,
    @Args('input') input: AssignPlanInput,
  ): Promise<SuccessResponse> {
    return this.plans.assignPlan(scope, input);
  }

  @Mutation(() => SuccessResponse)
  endCommissionAssignment(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('employeeUuid', { type: () => String }) employeeUuid: string,
    @Args('planUuid', { type: () => String }) planUuid: string,
    @Args('validTo', { type: () => String }) validTo: string,
  ): Promise<SuccessResponse> {
    return this.plans.endAssignment(scope, employeeUuid, planUuid, validTo);
  }

  // ─── Aprobar, liquidar, pagar ───────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  approveCommissions(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('input') input: SettlementInput,
  ): Promise<SuccessResponse> {
    return this.settlements.approve(scope, input, user.id);
  }

  @Mutation(() => SuccessResponse)
  unapproveCommissions(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('input') input: SettlementInput,
  ): Promise<SuccessResponse> {
    return this.settlements.unapprove(scope, input, user.id);
  }

  @Mutation(() => SuccessResponse)
  cancelCommissionEntry(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('reason', { type: () => String }) reason: string,
  ): Promise<SuccessResponse> {
    return this.settlements.cancelEntry(scope, uuid, reason);
  }

  @Mutation(() => SuccessResponse)
  createCommissionSettlement(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('input') input: SettlementInput,
  ): Promise<SuccessResponse> {
    return this.settlements.createSettlement(scope, input, user.id);
  }

  @Mutation(() => SuccessResponse)
  payCommissionSettlement(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('paymentMethodUuid', { type: () => String, nullable: true })
    paymentMethodUuid?: string,
    @Args('reference', { type: () => String, nullable: true })
    reference?: string,
  ): Promise<SuccessResponse> {
    return this.settlements.paySettlement(
      scope,
      { storeUuid, uuid, paymentMethodUuid, reference },
      user.id,
    );
  }

  @Mutation(() => SuccessResponse)
  cancelCommissionSettlement(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.settlements.cancelSettlement(scope, uuid);
  }
}
