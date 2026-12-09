import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import {
  IrWithholdingDisabledReason,
  IrWithholdingMovement,
  IrWithholdingSourceType,
  IrWithholdingStatus,
  IrWithholdingSuggestion,
} from '../../utils/enums';

/** Un código del catálogo de retenciones en la fuente. */
@ObjectType()
export class IrWithholdingCode {
  @Field(() => String) code: string;
  @Field(() => String) concept: string;
  /** Alícuota en fracción (`0.02` = 2 %). */
  @Field(() => Float) rate: number;
  /** Base mínima por factura; nulo = sin mínimo. */
  @Field(() => Float, { nullable: true }) minimumBase: number | null;
  @Field(() => Boolean) canWithhold: boolean;
  @Field(() => Boolean) canReceive: boolean;
}

@ObjectType()
export class IrWithholdingSettings {
  /** La tienda puede retener hoy. */
  @Field(() => Boolean) isEnabled: boolean;
  @Field(() => IrWithholdingDisabledReason, { nullable: true })
  disabledReason: IrWithholdingDisabledReason | null;
  /** 6b: solo una tienda de régimen general acredita retenciones al PMD. */
  @Field(() => Boolean) canRegisterReceived: boolean;
  @Field(() => String) catalogVersion: string;
  @Field(() => String) defaultCode: string;
  @Field(() => [IrWithholdingCode]) codes: IrWithholdingCode[];
}

@ObjectType()
export class IrWithholdingProposal {
  @Field(() => IrWithholdingSuggestion) suggestion: IrWithholdingSuggestion;
  @Field(() => String) code: string;
  @Field(() => String) concept: string;
  @Field(() => Float) rate: number;
  @Field(() => Float, { nullable: true }) minimumBase: number | null;
  /** Base sin IVA del documento. */
  @Field(() => Float) documentSubtotal: number;
  @Field(() => Float) baseAmount: number;
  /**
   * `round2(baseAmount × rate)`, también si el proveedor es exento o cuota fija
   * (lo que se retendría al forzar). 0 si falta RUC o está bajo el mínimo.
   */
  @Field(() => Float) amount: number;
  @Field(() => Boolean) isBelowMinimum: boolean;
  @Field(() => String, { nullable: true }) partyName: string | null;
  @Field(() => String, { nullable: true }) partyTaxId: string | null;
}

/** La retención activa de un documento, tal como la muestran las filas. */
@ObjectType()
export class IrWithholdingSummary {
  @Field(() => String) uuid: string;
  /** `RET-000012`. */
  @Field(() => String) number: string;
  @Field(() => String) code: string;
  @Field(() => Float) rate: number;
  @Field(() => Float) baseAmount: number;
  @Field(() => Float) amount: number;
  @Field(() => String) withheldOn: string;
}

@ObjectType()
export class IrWithholdingCertificateIssuer {
  @Field(() => String, { nullable: true }) legalName: string | null;
  @Field(() => String) tradeName: string;
  @Field(() => String) taxId: string;
  @Field(() => String, { nullable: true }) address: string | null;
}

/** Constancia de retención con los 6 campos mínimos del art. 57. */
@ObjectType()
export class IrWithholdingCertificate {
  @Field(() => String) uuid: string;
  @Field(() => String) number: string;
  @Field(() => IrWithholdingStatus) status: IrWithholdingStatus;
  @Field(() => String) withheldOn: string;
  /** Campo 1: el retenedor. */
  @Field(() => IrWithholdingCertificateIssuer)
  issuer: IrWithholdingCertificateIssuer;
  /** Campo 2: el retenido. */
  @Field(() => String) partyName: string;
  @Field(() => String) partyTaxId: string;
  @Field(() => String) code: string;
  /** Campo 3: el concepto. */
  @Field(() => String) concept: string;
  /** Campo 4: base sin IVA ni ISC. */
  @Field(() => Float) baseAmount: number;
  /** Campo 5: lo retenido. */
  @Field(() => Float) amount: number;
  /** Campo 6: la alícuota. */
  @Field(() => Float) rate: number;
  @Field(() => IrWithholdingSourceType) sourceType: IrWithholdingSourceType;
  /** `FC-…` o `GAS-…`. */
  @Field(() => String) documentNumber: string;
  @Field(() => String, { nullable: true })
  supplierDocumentNumber: string | null;
  @Field(() => String, { nullable: true }) voidedOn: string | null;
  @Field(() => String, { nullable: true }) voidReason: string | null;
  /** Número de la constancia que esta reemplaza (devolución parcial). */
  @Field(() => String, { nullable: true }) replacesNumber: string | null;
}

@ObjectType()
export class IrWithholdingReportRow {
  @Field(() => String) uuid: string;
  @Field(() => String) number: string;
  @Field(() => IrWithholdingMovement) movement: IrWithholdingMovement;
  /** `withheldOn` o `voidedOn`, según el movimiento. */
  @Field(() => String) date: string;
  @Field(() => String) partyName: string;
  @Field(() => String) partyTaxId: string;
  @Field(() => String) code: string;
  @Field(() => Float) rate: number;
  /** Con signo: negativa si fue anulada. */
  @Field(() => Float) baseAmount: number;
  /** Con signo: negativo si fue anulada. */
  @Field(() => Float) amount: number;
  @Field(() => IrWithholdingSourceType) sourceType: IrWithholdingSourceType;
  @Field(() => String) documentNumber: string;
}

@ObjectType()
export class IrWithholdingCodeTotal {
  @Field(() => String) code: string;
  @Field(() => String) concept: string;
  @Field(() => Float) rate: number;
  /** Filas `WITHHELD` del código. */
  @Field(() => Int) count: number;
  /** Neto: retenido menos anulado. */
  @Field(() => Float) baseAmount: number;
  @Field(() => Float) amount: number;
}

@ObjectType()
export class IrWithholdingsMadeReport {
  @Field(() => Int) year: number;
  @Field(() => Int) month: number;
  @Field(() => String) periodStart: string;
  @Field(() => String) periodEnd: string;
  /** Día 5 del mes siguiente, sin corrimiento por feriado. */
  @Field(() => String) dueDate: string;
  /** La tienda puede retener hoy (aviso; el reporte se devuelve igual). */
  @Field(() => Boolean) isEnabled: boolean;
  @Field(() => [IrWithholdingReportRow]) rows: IrWithholdingReportRow[];
  @Field(() => [IrWithholdingCodeTotal]) byCode: IrWithholdingCodeTotal[];
  @Field(() => Float) totalBase: number;
  /** Lo que se paga el día 5. */
  @Field(() => Float) totalAmount: number;
}
