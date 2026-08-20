import { Field, Float, InputType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/** Una línea del conteo: la variante y lo que se contó de verdad. */
@InputType()
export class AdjustmentLineInput {
  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  /**
   * Lo que hay en el estante, contado.
   *
   * Se manda lo contado y **no la diferencia** a propósito: la diferencia la
   * calcula el servidor contra el saldo que acaba de bloquear. Si viniera
   * hecha, dos conteos simultáneos de la misma variante aplicarían los dos su
   * resta sobre el mismo saldo de partida, y el resultado no sería ninguno de
   * los dos conteos.
   */
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Field(() => Float)
  countedQuantity: number;

  /** Motivo de esta línea, si difiere del motivo general. */
  @IsOptional()
  @IsString()
  @Length(1, 255)
  @Field(() => String, { nullable: true })
  reason?: string;
}

/**
 * Un ajuste por conteo.
 *
 * Se registra ya asentado: no hay borrador. Contar el estante y guardar el
 * papel para después es lo que hace que el ajuste se registre con el saldo de
 * ayer, y entonces corrige mal. Cuando haga falta un conteo largo de varios
 * días, eso es un `InventoryCount`, que es otra cosa y tiene su propia tabla.
 */
@InputType()
export class CreateAdjustmentInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  /**
   * Por qué se ajusta. Obligatorio.
   *
   * Un ajuste sin motivo es mercadería que aparece o desaparece sin
   * explicación, y es justo el asiento por el que se tapa un faltante.
   */
  @IsString()
  @Length(4, 255)
  @Field(() => String)
  reason: string;

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => AdjustmentLineInput)
  @Field(() => [AdjustmentLineInput])
  lines: AdjustmentLineInput[];
}

/** Una línea del traslado. */
@InputType()
export class TransferLineInput {
  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Field(() => Float)
  quantity: number;
}

/**
 * Un traslado entre sucursales.
 *
 * Nace en borrador. La mercadería no se mueve hasta que se envía, porque hasta
 * ese momento el traslado es una intención: alguien escribió una lista y
 * todavía no cargó la camioneta.
 */
@InputType()
export class CreateTransferInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  sourceBranchUuid: string;

  @IsUUID()
  @Field(() => String)
  destinationBranchUuid: string;

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => TransferLineInput)
  @Field(() => [TransferLineInput])
  lines: TransferLineInput[];
}

/**
 * Lo que de verdad llegó de cada línea.
 *
 * Se identifica por variante y no por un id de línea porque las líneas de un
 * traslado no tienen identificador público —ni les hace falta: dentro de un
 * traslado una variante aparece una sola vez, y es lo que la pantalla tiene a
 * mano cuando alguien está contando cajas en la puerta.
 */
@InputType()
export class ReceiveLineInput {
  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Field(() => Float)
  receivedQuantity: number;
}

/**
 * La recepción de un traslado.
 *
 * Admite recibir **menos de lo que se envió**, y esa es la razón de que exista
 * como paso propio: entre las dos sucursales se rompe, se moja y se pierde
 * mercadería. Dar por recibido lo enviado sin contar convierte cada merma de
 * transporte en un faltante inexplicable de la sucursal que recibe.
 */
@InputType()
export class ReceiveTransferInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  uuid: string;

  /** Si no viene, se recibe lo enviado. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ReceiveLineInput)
  @Field(() => [ReceiveLineInput], { nullable: true })
  lines?: ReceiveLineInput[];

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  @Field(() => String, { nullable: true })
  notes?: string;
}

/**
 * Los niveles de reposición de una variante en una sucursal.
 *
 * Son por sucursal y no por producto porque la pulpería del barrio y la de la
 * carretera no venden lo mismo: el mínimo que tiene sentido en una es
 * desabastecimiento en la otra.
 */
@InputType()
export class SetStockLevelsInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  @IsUUID()
  @Field(() => String)
  variantUuid: string;

  /** Por debajo de esto, la variante sale en "por acabarse". */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  minimumStock?: number;

  /** Cuánto pedir cuando se llega al mínimo. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Field(() => Float, { nullable: true })
  reorderQuantity?: number;
}
