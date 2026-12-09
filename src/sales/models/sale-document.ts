import { Field, Float, ObjectType } from '@nestjs/graphql';

import {
  DocumentType,
  FiscalRegime,
  SaleStatus,
  TaxClassification,
} from '../../utils/enums';

/** Si la sucursal puede ofrecer factura en el POS, y si no, por qué. */
@ObjectType()
export class PosInvoicing {
  @Field(() => Boolean) isAvailable: boolean;

  /** Null si y solo si `isAvailable`; si no, el texto de E1-E4. */
  @Field(() => String, { nullable: true }) unavailableReason: string | null;

  @Field(() => String, { nullable: true }) series: string | null;

  @Field(() => FiscalRegime, { nullable: true })
  fiscalRegime: FiscalRegime | null;

  /** Informativo: no bloquea la factura. */
  @Field(() => Boolean) hasDgiAuthorization: boolean;
}

/** Encabezado del emisor, leído en vivo de la tienda y la sucursal. */
@ObjectType()
export class SaleDocumentIssuer {
  @Field(() => String) tradeName: string;
  @Field(() => String, { nullable: true }) legalName: string | null;
  @Field(() => String, { nullable: true }) taxId: string | null;
  @Field(() => String, { nullable: true }) address: string | null;
  @Field(() => String, { nullable: true }) phone: string | null;
  @Field(() => String) branchName: string;
  @Field(() => FiscalRegime, { nullable: true })
  fiscalRegime: FiscalRegime | null;
}

@ObjectType()
export class SaleDocumentLine {
  @Field(() => String) description: string;
  @Field(() => String, { nullable: true }) sku: string | null;
  @Field(() => Float) quantity: number;
  @Field(() => Float) unitPrice: number;
  @Field(() => Float) discountAmount: number;

  /** Base sin IVA. */
  @Field(() => Float) subtotal: number;
  @Field(() => Float) taxAmount: number;
  @Field(() => Float) total: number;

  /** `taxClassification == GRAVADO`. */
  @Field(() => Boolean) isTaxed: boolean;

  /**
   * Precedencia `GRAVADO > EXPORTACION > EXONERADO > EXENTO`; sin filas de
   * impuesto es `EXENTO`.
   */
  @Field(() => TaxClassification) taxClassification: TaxClassification;
}

@ObjectType()
export class SaleDocumentTax {
  @Field(() => String) name: string;

  /** Fracción, como se guarda: 0.15. */
  @Field(() => Float) rate: number;

  /** Suma del subtotal de las líneas con este impuesto (solo `GRAVADO`). */
  @Field(() => Float) base: number;
  @Field(() => Float) amount: number;
}

@ObjectType()
export class SaleDocumentPayment {
  @Field(() => String) methodName: string;
  @Field(() => Float) amount: number;
  @Field(() => String, { nullable: true }) reference: string | null;
}

/**
 * Contenido fiscal completo de una venta cobrada, para imprimir y reimprimir.
 *
 * Las bases se separan al leer por el tipo congelado en `sale_item_taxes`
 * (docs/taxes.md).
 */
@ObjectType()
export class SaleDocument {
  @Field(() => String) uuid: string;
  @Field(() => DocumentType) documentType: DocumentType;
  @Field(() => String) saleNumber: string;
  @Field(() => String, { nullable: true }) invoiceSeries: string | null;
  @Field(() => SaleStatus) status: SaleStatus;

  /** `status = CANCELLED`: imprimir ANULADA. */
  @Field(() => Boolean) isCancelled: boolean;
  @Field(() => String, { nullable: true }) cancellationReason: string | null;
  @Field(() => Date) issuedAt: Date;

  /** `creditAmount > 0` → Crédito; si no, Contado. */
  @Field(() => Boolean) isCreditSale: boolean;
  @Field(() => String) currencyCode: string;
  @Field(() => SaleDocumentIssuer) issuer: SaleDocumentIssuer;

  /** Null → imprimir «Consumidor final». */
  @Field(() => String, { nullable: true }) customerName: string | null;
  @Field(() => String, { nullable: true }) customerTaxId: string | null;
  @Field(() => String, { nullable: true }) sellerName: string | null;
  @Field(() => [SaleDocumentLine]) lines: SaleDocumentLine[];

  /**
   * Sin IVA y ya con descuento. Invariante: `taxableBase + zeroRatedBase +
   * exemptBase + exoneratedBase`.
   */
  @Field(() => Float) subtotal: number;
  @Field(() => Float) discountTotal: number;
  /** Σ subtotal de líneas `GRAVADO`. */
  @Field(() => Float) taxableBase: number;
  /** Σ subtotal de líneas `EXPORTACION` (tasa 0 %). */
  @Field(() => Float) zeroRatedBase: number;
  /** Σ subtotal de líneas `EXENTO` (incluye las sin impuesto). */
  @Field(() => Float) exemptBase: number;
  /** Σ subtotal de líneas `EXONERADO`. */
  @Field(() => Float) exoneratedBase: number;
  @Field(() => [SaleDocumentTax]) taxes: SaleDocumentTax[];
  @Field(() => Float) taxTotal: number;
  @Field(() => Float) total: number;
  @Field(() => Float) paidTotal: number;
  @Field(() => Float) changeTotal: number;
  @Field(() => Float) creditAmount: number;
  @Field(() => [SaleDocumentPayment]) payments: SaleDocumentPayment[];

  /** `taxTotal > 0 || issuer.fiscalRegime = GENERAL`. */
  @Field(() => Boolean) showsTaxBreakdown: boolean;

  /** La copia de la venta, no la vigente de la sucursal. */
  @Field(() => String, { nullable: true })
  dgiAuthorizationNumber: string | null;
  @Field(() => String, { nullable: true })
  dgiAuthorizationDate: string | null;
  @Field(() => String, { nullable: true }) notes: string | null;
}
