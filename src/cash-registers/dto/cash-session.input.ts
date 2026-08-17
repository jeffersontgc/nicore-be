import { Field, Float, InputType } from '@nestjs/graphql';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

import { CashMovementType } from '../../utils/enums';

/** Apertura del turno. */
@InputType()
export class OpenCashSessionInput {
  /** La tienda la lee TenantGuard de aquí; el servicio no la usa directamente. */
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  cashRegisterUuid: string;

  /**
   * Fondo con el que arranca el turno.
   *
   * Es contra este número que se mide el cierre, así que se cuenta al abrir y
   * no se hereda del turno anterior: los billetes son los mismos, pero quien
   * responde por ellos cambia.
   */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float)
  openingAmount: number;
}

/** Retiro o ingreso de cambio. */
@InputType()
export class RegisterCashMovementInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  cashSessionUuid: string;

  /** Solo `WITHDRAWAL` o `DEPOSIT`. El resto lo genera su propia operación. */
  @IsEnum(CashMovementType)
  @Field(() => CashMovementType)
  movementType: CashMovementType;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Field(() => Float)
  amount: number;

  /**
   * Obligatorio.
   *
   * Un movimiento sin motivo no se puede explicar tres semanas después, que es
   * justo cuando alguien lo pregunta.
   */
  @IsString()
  @MaxLength(255)
  @Field(() => String)
  reason: string;
}

/** Cierre del turno con el conteo físico. */
@InputType()
export class CloseCashSessionInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  cashSessionUuid: string;

  /**
   * Lo que el cajero contó en la gaveta.
   *
   * El esperado **no viaja en la petición**: lo calcula el servidor. Si el
   * cliente pudiera mandarlo, el arqueo dejaría de medir nada.
   */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Field(() => Float)
  countedAmount: number;

  /** Obligatoria si hay diferencia. Lo comprueba el servicio. */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Field(() => String, { nullable: true })
  notes?: string;
}
