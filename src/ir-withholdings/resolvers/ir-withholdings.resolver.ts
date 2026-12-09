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
  IrWithholdingProposalArgs,
  IrWithholdingsMadeReportArgs,
  VoidIrWithholdingArgs,
} from '../dto/ir-withholding.args';
import {
  IrWithholdingCertificate,
  IrWithholdingProposal,
  IrWithholdingSettings,
  IrWithholdingsMadeReport,
} from '../models/ir-withholding';
import { IrWithholdingsService } from '../services/ir-withholdings.service';
import { IrWithholdingsViewsService } from '../services/ir-withholdings-views.service';

/**
 * Retenciones IR en la fuente que hace la tienda. La configuración, la
 * propuesta y la constancia las ve cualquier usuario de la tienda (quien
 * registra la compra o el gasto no es necesariamente el dueño); anular y el
 * reporte mensual son del dueño.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard)
export class IrWithholdingsResolver {
  constructor(
    private readonly views: IrWithholdingsViewsService,
    private readonly writes: IrWithholdingsService,
  ) {}

  @Query(() => IrWithholdingSettings, { name: 'irWithholdingSettings' })
  settings(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
  ): Promise<IrWithholdingSettings> {
    return this.views.settings(scope);
  }

  @Query(() => IrWithholdingProposal, { name: 'irWithholdingProposal' })
  proposal(
    @Tenant() scope: TenantScope,
    @Args() args: IrWithholdingProposalArgs,
  ): Promise<IrWithholdingProposal> {
    return this.views.proposal(scope, args);
  }

  @Query(() => IrWithholdingCertificate, { name: 'irWithholdingCertificate' })
  certificate(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<IrWithholdingCertificate> {
    return this.views.certificate(scope, uuid);
  }

  @Query(() => IrWithholdingsMadeReport, { name: 'irWithholdingsMadeReport' })
  @UseGuards(StoreOwnerGuard)
  madeReport(
    @Tenant() scope: TenantScope,
    @Args() args: IrWithholdingsMadeReportArgs,
  ): Promise<IrWithholdingsMadeReport> {
    return this.views.madeReport(scope, args.year, args.month);
  }

  @Mutation(() => SuccessResponse, { name: 'voidIrWithholding' })
  @UseGuards(StoreOwnerGuard)
  voidIrWithholding(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args() args: VoidIrWithholdingArgs,
  ): Promise<SuccessResponse> {
    return this.writes.voidByUuid(
      scope,
      Number(user.id),
      args.uuid,
      args.reason,
    );
  }
}
