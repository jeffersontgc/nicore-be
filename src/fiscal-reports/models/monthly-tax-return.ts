import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import {
  FiscalRegime,
  FiscalReturnAvailability,
  PmdExemptReason,
  TaxClassification,
  TaxpayerSize,
} from '../../utils/enums';

@ObjectType()
export class VatSalesLine {
  @Field(() => TaxClassification) classification: TaxClassification;
  /** Σ sale_items.subtotal de ventas vigentes. */
  @Field(() => Float) salesBase: number;
  /** Σ sale_return_items.subtotal. */
  @Field(() => Float) returnsBase: number;
  /** salesBase - returnsBase (puede ser negativo). */
  @Field(() => Float) netBase: number;
  /** 0 salvo GRAVADO. */
  @Field(() => Float) salesVat: number;
  /** 0 salvo GRAVADO. */
  @Field(() => Float) returnsVat: number;
  @Field(() => Float) netVat: number;
}

@ObjectType()
export class VatReturn {
  /** Siempre 4, en orden GRAVADO, EXENTO, EXONERADO, EXPORTACION. */
  @Field(() => [VatSalesLine]) lines: VatSalesLine[];
  @Field(() => Int) saleCount: number;
  @Field(() => Int) saleReturnCount: number;
  @Field(() => Float) debitVat: number;
  @Field(() => Float) creditVat: number;
  @Field(() => Float) purchaseReturnsVat: number;
  @Field(() => Float) netCreditVat: number;
  @Field(() => Float) nonCreditableVat: number;
  /** debitVat - netCreditVat, con signo. */
  @Field(() => Float) balance: number;
  @Field(() => Float) vatPayable: number;
  @Field(() => Float) vatInFavor: number;
  /** Filas del anexo sin RUC válido o sin número de documento. */
  @Field(() => Int) creditRowsWithIssues: number;
}

@ObjectType()
export class PmdReturn {
  /** Σ netBase de las 4 clasificaciones. */
  @Field(() => Float) grossIncome: number;
  @Field(() => TaxpayerSize) taxpayerSize: TaxpayerSize;
  /** Fracción de la categoría, aunque esté exenta. */
  @Field(() => Float) categoryRate: number;
  /** Tasa efectiva del período: 0 si está exenta. */
  @Field(() => Float) appliedRate: number;
  @Field(() => Float) amount: number;
  @Field(() => Boolean) isExempt: boolean;
  @Field(() => PmdExemptReason, { nullable: true })
  exemptReason: PmdExemptReason | null;
  /** YYYY-MM-DD; nulo si no hay fecha de inicio de operaciones. */
  @Field(() => String, { nullable: true }) exemptUntil: string | null;
  @Field(() => String, { nullable: true }) operationsStartedOn: string | null;
}

@ObjectType()
export class MonthlyTaxReturn {
  @Field(() => Int) year: number;
  @Field(() => Int) month: number;
  @Field(() => String) periodStart: string;
  @Field(() => String) periodEnd: string;
  @Field(() => FiscalReturnAvailability)
  availability: FiscalReturnAvailability;
  @Field(() => FiscalRegime, { nullable: true })
  fiscalRegime: FiscalRegime | null;
  @Field(() => Boolean) isProfileComplete: boolean;
  @Field(() => Boolean) isTaxEnabled: boolean;
  @Field(() => VatReturn, { nullable: true }) vat: VatReturn | null;
  @Field(() => PmdReturn, { nullable: true }) pmd: PmdReturn | null;
}
