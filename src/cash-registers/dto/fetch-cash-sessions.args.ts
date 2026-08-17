import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

import { CashSessionStatus } from '../../utils/enums';

/** Argumentos del historial de turnos de caja. */
@ArgsType()
export class FetchCashSessionsArgs {
  /**
   * Tienda concreta. Obligatoria: el historial se lee siempre de una tienda,
   * y mezclar turnos de dos negocios en una tabla no significa nada.
   */
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Sucursal, si se quiere acotar a una sola. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsOptional()
  @IsEnum(CashSessionStatus)
  @Field(() => CashSessionStatus, { nullable: true })
  status?: CashSessionStatus;

  /**
   * Desde y hasta se comparan contra la **apertura**, no contra el cierre.
   *
   * Es la convención de día comercial de `docs/cash-register.md`: el turno que
   * abre a las seis de la tarde y cierra a la una de la madrugada pertenece al
   * día en que abrió, y así la jornada no se parte en dos.
   */
  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 20 })
  take: number;
}
