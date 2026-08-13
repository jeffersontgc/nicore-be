import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { JournalEntryStatus } from '../../utils/enums';

/** Argumentos de consulta paginada de asientos contables. */
@ArgsType()
export class FetchJournalEntriesArgs {
  /** Página a consultar (1-indexada). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  /** Cantidad de registros por página. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number;

  /** Texto de búsqueda por número de asiento o descripción. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  /** Filtrar por estado del asiento. */
  @IsOptional()
  @IsEnum(JournalEntryStatus)
  @Field(() => JournalEntryStatus, { nullable: true })
  status?: JournalEntryStatus;

  /** Filtrar por tienda (uuid). */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;
}
