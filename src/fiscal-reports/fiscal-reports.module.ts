import { Module } from '@nestjs/common';

import { StoresModule } from '../stores/stores.module';
import { FiscalReportsResolver } from './resolvers/fiscal-reports.resolver';
import { MonthlyTaxReturnService } from './services/monthly-tax-return.service';
import { VatCreditAnnexService } from './services/vat-credit-annex.service';
import { VatCreditAnnexFileService } from './services/vat-credit-annex-file.service';
import { VatDebitService } from './services/vat-debit.service';

/**
 * Reportes fiscales de la DMI: anexo «Crédito Fiscal IVA» (consulta y .xlsx) y
 * liquidación mensual de IVA/PMD (docs/dgi-nicaragua.md).
 */
@Module({
  imports: [StoresModule],
  providers: [
    VatCreditAnnexService,
    VatCreditAnnexFileService,
    VatDebitService,
    MonthlyTaxReturnService,
    FiscalReportsResolver,
  ],
})
export class FiscalReportsModule {}
