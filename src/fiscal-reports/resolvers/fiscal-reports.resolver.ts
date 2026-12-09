import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';

import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { VatCreditAnnexArgs } from '../dto/vat-credit-annex.args';
import { GeneratedFile } from '../models/generated-file';
import { MonthlyTaxReturn } from '../models/monthly-tax-return';
import { VatCreditAnnex } from '../models/vat-credit-annex';
import { MonthlyTaxReturnService } from '../services/monthly-tax-return.service';
import { VatCreditAnnexService } from '../services/vat-credit-annex.service';
import { VatCreditAnnexFileService } from '../services/vat-credit-annex-file.service';

/**
 * Reportes fiscales (DMI). **Solo el dueño**: dicen cuánto IVA acredita el
 * negocio, y eso no es información del mostrador.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
export class FiscalReportsResolver {
  constructor(
    private readonly vatCreditAnnex: VatCreditAnnexService,
    private readonly vatCreditAnnexFile: VatCreditAnnexFileService,
    private readonly monthlyTaxReturn: MonthlyTaxReturnService,
  ) {}

  /** Anexo «Crédito Fiscal IVA» de un mes. */
  @Query(() => VatCreditAnnex, { name: 'vatCreditAnnex' })
  findVatCreditAnnex(
    @Tenant() scope: TenantScope,
    @Args() args: VatCreditAnnexArgs,
  ): Promise<VatCreditAnnex> {
    return this.vatCreditAnnex.find(scope, args.year, args.month);
  }

  /** Anexo de crédito fiscal en .xlsx (base64), con el layout de la DGI. */
  @Query(() => GeneratedFile, { name: 'vatCreditAnnexFile' })
  generateVatCreditAnnexFile(
    @Tenant() scope: TenantScope,
    @Args() args: VatCreditAnnexArgs,
  ): Promise<GeneratedFile> {
    return this.vatCreditAnnexFile.generate(scope, args.year, args.month);
  }

  /** Liquidación mensual de IVA y PMD. */
  @Query(() => MonthlyTaxReturn, { name: 'monthlyTaxReturn' })
  findMonthlyTaxReturn(
    @Tenant() scope: TenantScope,
    @Args() args: VatCreditAnnexArgs,
  ): Promise<MonthlyTaxReturn> {
    return this.monthlyTaxReturn.find(scope, args.year, args.month);
  }
}
