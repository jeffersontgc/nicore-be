import { Field, Float, ObjectType } from '@nestjs/graphql';

import {
  FiscalRegime,
  TaxpayerPersonType,
  TaxpayerSize,
} from '../../utils/enums';

/**
 * El perfil fiscal de la tienda tal como lo ve su dueño. RUC y razón social
 * son de solo lectura aquí: se editan en los datos de la tienda.
 */
@ObjectType()
export class StoreFiscalProfileView {
  @Field(() => String) storeUuid: string;
  @Field(() => String, { nullable: true }) legalName?: string | null;
  /** Tal cual está guardado; puede ser un valor legado inválido. */
  @Field(() => String, { nullable: true }) taxId?: string | null;
  @Field(() => Boolean) isTaxIdValid: boolean;
  /** Nulo = sin declarar. */
  @Field(() => FiscalRegime, { nullable: true })
  fiscalRegime?: FiscalRegime | null;
  @Field(() => TaxpayerPersonType, { nullable: true })
  personType?: TaxpayerPersonType | null;
  @Field(() => TaxpayerSize) taxpayerSize: TaxpayerSize;
  @Field(() => Boolean) isWithholdingAgent: boolean;
  @Field(() => String, { nullable: true }) municipality?: string | null;
  /** `YYYY-MM-DD`. */
  @Field(() => String, { nullable: true }) operationsStartedOn?: string | null;
  /** Solo lectura: lo ajusta Nicore. */
  @Field(() => Boolean) taxEnabled: boolean;
  /** Tasa de PMD para hoy; 0 si exento; nulo si el régimen no es GENERAL. */
  @Field(() => Float, { nullable: true }) pmdRate?: number | null;
  @Field(() => Boolean) isPmdExempt: boolean;
  @Field(() => Boolean) isComplete: boolean;
}
