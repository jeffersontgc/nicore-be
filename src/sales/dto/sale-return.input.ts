import { Field, Float, InputType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** Una línea que vuelve. */
@InputType()
export class SaleReturnLineInput {
  /**
   * La **línea de la venta**, no la variante.
   *
   * Un cliente puede haber comprado el mismo martillo en dos líneas a precios
   * distintos —una con descuento y otra sin él— y devolver una de las dos. Con
   * la variante no habría forma de saber a qué precio se devuelve, y el importe
   * de la nota de crédito saldría inventado.
   */
  @IsUUID()
  @Field(() => String)
  saleItemUuid: string;

  /** Tres decimales: se devuelve media libra de clavos. */
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Field(() => Float)
  quantity: number;
}

/**
 * Devolución de una venta, total o parcial.
 *
 * **No es lo mismo que anular.** Anular deshace la venta entera el mismo día,
 * dentro del turno en que se cobró, y la deja como si no hubiera pasado. Devolver
 * es un hecho nuevo: el cliente vuelve el jueves con dos de los cinco tubos, la
 * venta del lunes sigue existiendo, y lo que se emite es una nota de crédito.
 *
 * De esa diferencia salen las consecuencias: la mercadería vuelve al inventario,
 * el impuesto se recupera, la comisión del vendedor baja en proporción y el libro
 * lleva su asiento de devolución.
 */
@InputType()
export class CreateSaleReturnInput {
  /** Lo lee TenantGuard para verificar el alcance antes de llegar al servicio. */
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  saleUuid: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SaleReturnLineInput)
  @Field(() => [SaleReturnLineInput])
  lines: SaleReturnLineInput[];

  /**
   * Por qué vuelve.
   *
   * Obligatorio y con mínimo real. Una devolución sin motivo es mercadería que
   * reaparece en el inventario y plata que sale de la caja sin que nadie pueda
   * explicar por qué tres meses después.
   */
  @IsString()
  @Length(4, 500)
  @Field(() => String)
  reason: string;

  /**
   * Con qué se le devuelve la plata.
   *
   * Opcional: si la venta fue al fiado y sigue debiendo, lo primero que hace la
   * devolución es **bajar la deuda**, y ahí no sale plata de ningún lado. Solo
   * hace falta cuando queda algo por devolver en dinero.
   */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  refundMethodUuid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  reference?: string;
}
