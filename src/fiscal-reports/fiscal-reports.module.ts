import { Module } from '@nestjs/common';

import { FiscalReportsResolver } from './resolvers/fiscal-reports.resolver';
import { VatCreditAnnexService } from './services/vat-credit-annex.service';

/**
 * Reportes fiscales de la DMI. Hoy solo el anexo «Crédito Fiscal IVA»; el
 * export a Excel y la liquidación mensual llegan con el paso 5 del plan
 * (docs/dgi-nicaragua.md).
 */
@Module({
  providers: [VatCreditAnnexService, FiscalReportsResolver],
})
export class FiscalReportsModule {}
