import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import { VatCreditSourceType } from '../../utils/enums';

/**
 * Una fila del anexo «Crédito Fiscal IVA» de la DMI (columnas A-H).
 *
 * Los nombres van tal como se guardaron: sanearlos (quitar guiones, puntos y
 * demás) lo hace el export del paso 5.
 */
@ObjectType()
export class VatCreditAnnexRow {
  @Field(() => VatCreditSourceType) sourceType: VatCreditSourceType;
  @Field(() => String) sourceUuid: string;
  /** FC-… (compra) o GAS-… (gasto). */
  @Field(() => String) sourceNumber: string;
  /** A: RUC del proveedor (snapshot). Nulo solo en datos viejos. */
  @Field(() => String, { nullable: true }) supplierTaxId: string | null;
  /** B: nombre o razón social, sin sanear. */
  @Field(() => String, { nullable: true }) supplierName: string | null;
  /** C: número del documento. Nulo solo en datos viejos. */
  @Field(() => String, { nullable: true }) documentNumber: string | null;
  /** D: descripción. */
  @Field(() => String) description: string;
  /** E: fecha de emisión (YYYY-MM-DD); si no se guardó, la de registro. */
  @Field(() => String) issueDate: string;
  /** F: Σ subtotal de las líneas con IVA (base gravada). */
  @Field(() => Float) taxableBase: number;
  /** G: Σ IVA de las líneas. */
  @Field(() => Float) vatAmount: number;
  /** H: código de renglón. Siempre nulo por ahora (lo mapea el paso 5). */
  @Field(() => String, { nullable: true }) rowCode: string | null;
  /** Aviso para filas viejas marcadas `CREDITABLE` sin validar el RUC. */
  @Field(() => Boolean) isRucValid: boolean;
  @Field(() => Boolean) hasDocumentNumber: boolean;
}

@ObjectType()
export class VatCreditAnnex {
  @Field(() => Int) year: number;
  @Field(() => Int) month: number;
  @Field(() => [VatCreditAnnexRow]) rows: VatCreditAnnexRow[];
  /** Σ F. */
  @Field(() => Float) totalTaxableBase: number;
  /** Σ G. */
  @Field(() => Float) totalVat: number;
  /** IVA del mes en documentos que no son `CREDITABLE` (fue a costo o gasto). */
  @Field(() => Float) nonCreditableVat: number;
  /** IVA de devoluciones de compra `CREDITABLE` del mes. */
  @Field(() => Float) returnedVat: number;
}
