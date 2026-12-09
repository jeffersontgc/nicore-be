import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';

import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { VatCreditAnnexArgs } from '../dto/vat-credit-annex.args';
import { VatCreditAnnex } from '../models/vat-credit-annex';
import { VatCreditAnnexService } from '../services/vat-credit-annex.service';

/**
 * Reportes fiscales (DMI). **Solo el dueño**: dicen cuánto IVA acredita el
 * negocio, y eso no es información del mostrador.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
export class FiscalReportsResolver {
  constructor(private readonly vatCreditAnnex: VatCreditAnnexService) {}

  /** Anexo «Crédito Fiscal IVA» de un mes. */
  @Query(() => VatCreditAnnex, { name: 'vatCreditAnnex' })
  findVatCreditAnnex(
    @Tenant() scope: TenantScope,
    @Args() args: VatCreditAnnexArgs,
  ): Promise<VatCreditAnnex> {
    return this.vatCreditAnnex.find(scope, args.year, args.month);
  }
}
