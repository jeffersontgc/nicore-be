import { BadRequestException, Injectable } from '@nestjs/common';

import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  PMD_RATE_BY_SIZE,
  effectivePmdRate,
  isPmdExempt,
  pmdExemptUntil,
} from '../../stores/fiscal/fiscal-profile.rules';
import type { StoreFiscalProfile } from '../../stores/fiscal/fiscal-profile.types';
import { StoreFiscalProfileService } from '../../stores/services/store-fiscal-profile.service';
import {
  FiscalRegime,
  FiscalReturnAvailability,
  PmdExemptReason,
} from '../../utils/enums';
import { monthRange } from '../fiscal-period';
import { money } from '../money';
import {
  MonthlyTaxReturn,
  PmdReturn,
  VatReturn,
} from '../models/monthly-tax-return';
import { VatCreditAnnex } from '../models/vat-credit-annex';
import { VatDebit, VatDebitService } from './vat-debit.service';
import { VatCreditAnnexService } from './vat-credit-annex.service';

/**
 * Liquidación mensual de IVA y PMD. El crédito sale de `VatCreditAnnexService`
 * (misma fuente que el anexo) para que ambos cuadren por construcción. No
 * arrastra el saldo a favor del mes anterior: la DMI lo digita el dueño.
 */
@Injectable()
export class MonthlyTaxReturnService {
  constructor(
    private readonly profiles: StoreFiscalProfileService,
    private readonly vatDebit: VatDebitService,
    private readonly vatCreditAnnex: VatCreditAnnexService,
  ) {}

  async find(
    scope: TenantScope,
    year: number,
    month: number,
  ): Promise<MonthlyTaxReturn> {
    if (!scope.requestedStoreId) {
      throw new BadRequestException('El anexo necesita una tienda concreta.');
    }
    const storeId = scope.requestedStoreId;
    const { from, to, lastDay } = monthRange(year, month);
    const profile = await this.profiles.findByStoreId(storeId);

    const base: MonthlyTaxReturn = {
      year,
      month,
      periodStart: from,
      periodEnd: lastDay,
      availability: this.availabilityOf(profile),
      fiscalRegime: profile.fiscalRegime,
      isProfileComplete:
        profile.fiscalRegime !== null &&
        profile.personType !== null &&
        profile.isTaxIdValid,
      isTaxEnabled: profile.taxEnabled,
      vat: null,
      pmd: null,
    };
    if (base.availability !== FiscalReturnAvailability.AVAILABLE) return base;

    const [debit, credit] = await Promise.all([
      this.vatDebit.find(storeId, from, to),
      this.vatCreditAnnex.find(scope, year, month),
    ]);

    return {
      ...base,
      vat: this.buildVat(debit, credit),
      pmd: this.buildPmd(profile, debit, from),
    };
  }

  private availabilityOf(
    profile: StoreFiscalProfile,
  ): FiscalReturnAvailability {
    if (profile.fiscalRegime === null) {
      return FiscalReturnAvailability.MISSING_FISCAL_REGIME;
    }
    return profile.fiscalRegime === FiscalRegime.GENERAL
      ? FiscalReturnAvailability.AVAILABLE
      : FiscalReturnAvailability.NOT_GENERAL_REGIME;
  }

  private buildVat(debit: VatDebit, credit: VatCreditAnnex): VatReturn {
    const netCreditVat = money(credit.totalVat - credit.returnedVat);
    const balance = money(debit.debitVat - netCreditVat);
    return {
      lines: debit.lines,
      saleCount: debit.saleCount,
      saleReturnCount: debit.saleReturnCount,
      debitVat: debit.debitVat,
      creditVat: credit.totalVat,
      purchaseReturnsVat: credit.returnedVat,
      netCreditVat,
      nonCreditableVat: credit.nonCreditableVat,
      balance,
      vatPayable: Math.max(balance, 0),
      vatInFavor: Math.max(-balance, 0),
      creditRowsWithIssues: credit.rows.filter(
        (row) => !row.isRucValid || !row.hasDocumentNumber,
      ).length,
    };
  }

  private buildPmd(
    profile: StoreFiscalProfile,
    debit: VatDebit,
    periodStart: string,
  ): PmdReturn {
    const grossIncome = money(
      debit.lines.reduce((sum, line) => sum + line.netBase, 0),
    );
    const isExempt = isPmdExempt(profile.operationsStartedOn, periodStart);
    const appliedRate = effectivePmdRate(profile, periodStart) ?? 0;
    return {
      grossIncome,
      taxpayerSize: profile.taxpayerSize,
      categoryRate: PMD_RATE_BY_SIZE[profile.taxpayerSize],
      appliedRate,
      amount: money(Math.max(grossIncome, 0) * appliedRate),
      isExempt,
      exemptReason: isExempt ? PmdExemptReason.NEW_BUSINESS : null,
      exemptUntil: pmdExemptUntil(profile.operationsStartedOn),
      operationsStartedOn: profile.operationsStartedOn,
    };
  }
}
