import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import { PaymentMethodType, TaxClassification } from '../../utils/enums';

/**
 * Los catálogos de la tienda, con **cuánto se usan**.
 *
 * La cuenta de uso no es adorno: es lo que contesta la única pregunta difícil de
 * esta pantalla, que es si retirar algo va a romper lo que ya hay. Un impuesto
 * pegado a ochenta variantes y a mil líneas vendidas no se retira igual que uno
 * que nadie llegó a usar, y sin el número el dueño no tiene cómo saberlo.
 */
@ObjectType()
export class CatalogTaxRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String) code: string;
  /** Fracción: el 15 % es `0.15`. Ver docs/taxes.md. */
  @Field(() => Float) rate: number;
  /** Gravado, exento, exonerado o exportación (estos tres con tasa 0). */
  @Field(() => TaxClassification) classification: TaxClassification;
  /** Si el precio del estante ya lo lleva dentro. */
  @Field(() => Boolean) isInclusive: boolean;
  @Field(() => Boolean) isActive: boolean;
  /** El que se le pone a un producto nuevo. No se puede retirar. */
  @Field(() => Boolean) isDefault: boolean;
  /** Cuántas variantes lo llevan hoy. */
  @Field(() => Int) variantCount: number;
  /** Cuántas líneas vendidas se cobraron con él. */
  @Field(() => Int) soldLineCount: number;
}

@ObjectType()
export class CatalogPriceListRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  /** Puede venir vacío: la columna es nullable y el alta rápida no lo pide. */
  @Field(() => String, { nullable: true }) code?: string;
  @Field(() => String) currencyCode: string;
  /** La de siempre. Siempre hay una, y no se puede retirar. */
  @Field(() => Boolean) isDefault: boolean;
  @Field(() => Boolean) isActive: boolean;
  /** Cuántos precios tiene guardados. */
  @Field(() => Int) itemCount: number;
  /** Cuántos clientes compran con ella. */
  @Field(() => Int) customerCount: number;
  @Field(() => Int) saleCount: number;
}

@ObjectType()
export class CatalogPaymentMethodRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String) code: string;
  /** Manda: solo `CASH` toca la gaveta. No se cambia después de crear. */
  @Field(() => PaymentMethodType) type: PaymentMethodType;
  /** Si el punto de venta exige el número de la operación. */
  @Field(() => Boolean) requiresReference: boolean;
  /** Lo decide el tipo, no el dueño. Va para que se vea, no para tocarlo. */
  @Field(() => Boolean) allowsChange: boolean;
  @Field(() => Boolean) isActive: boolean;
  @Field(() => Boolean) isDefault: boolean;
  /** Cuántos cobros se hicieron con ella. */
  @Field(() => Int) paymentCount: number;
}

@ObjectType()
export class StoreCatalogsView {
  @Field(() => [CatalogTaxRow]) taxes: CatalogTaxRow[];
  @Field(() => [CatalogPriceListRow]) priceLists: CatalogPriceListRow[];
  @Field(() => [CatalogPaymentMethodRow])
  paymentMethods: CatalogPaymentMethodRow[];

  /**
   * Si la tienda traslada impuesto.
   *
   * Va acá porque decide si la pestaña de impuestos tiene sentido: en una
   * pulpería que no factura con IVA, la lista de impuestos es una pantalla que
   * no hay que llenar, y decirlo es mejor que dejarla vacía.
   */
  @Field(() => Boolean) taxEnabled: boolean;
}
