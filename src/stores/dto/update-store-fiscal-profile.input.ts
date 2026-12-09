import { Field, InputType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';

import {
  FiscalRegime,
  TaxpayerPersonType,
  TaxpayerSize,
} from '../../utils/enums';

/**
 * El perfil fiscal que el dueño declara. Todo opcional menos el uuid: lo que
 * no viene no cambia. Un `null` explícito en enums y booleanos falla: un perfil
 * declarado no vuelve a "sin declarar".
 */
@InputType()
export class UpdateStoreFiscalProfileInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @ValidateIf(
    (o: UpdateStoreFiscalProfileInput) => o.fiscalRegime !== undefined,
  )
  @IsEnum(FiscalRegime)
  @Field(() => FiscalRegime, { nullable: true })
  fiscalRegime?: FiscalRegime;

  @ValidateIf((o: UpdateStoreFiscalProfileInput) => o.personType !== undefined)
  @IsEnum(TaxpayerPersonType)
  @Field(() => TaxpayerPersonType, { nullable: true })
  personType?: TaxpayerPersonType;

  @ValidateIf(
    (o: UpdateStoreFiscalProfileInput) => o.taxpayerSize !== undefined,
  )
  @IsEnum(TaxpayerSize)
  @Field(() => TaxpayerSize, { nullable: true })
  taxpayerSize?: TaxpayerSize;

  @ValidateIf(
    (o: UpdateStoreFiscalProfileInput) => o.isWithholdingAgent !== undefined,
  )
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isWithholdingAgent?: boolean;

  /** "" borra; se recorta. */
  @IsOptional()
  @IsString()
  @Length(0, 100)
  @Field(() => String, { nullable: true })
  municipality?: string;

  /** `YYYY-MM-DD`; `null` borra. */
  @ValidateIf(
    (o: UpdateStoreFiscalProfileInput) =>
      o.operationsStartedOn !== undefined && o.operationsStartedOn !== null,
  )
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'La fecha debe ir como AAAA-MM-DD.',
  })
  @Field(() => String, { nullable: true })
  operationsStartedOn?: string | null;
}
