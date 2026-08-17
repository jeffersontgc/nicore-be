import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

/**
 * Argumentos comunes de todo reporte de la tienda.
 *
 * **`storeUuid` es obligatorio y no lo es por capricho.** Todo lo que agrupa por
 * fecha convierte a la zona horaria de la tienda (`stores.timezone`), y con el
 * alcance abierto a varias tiendas habría que elegir una zona para todas: dos
 * negocios en husos distintos partirían el día por sitios diferentes y el
 * reporte saldría mal sin lanzar ningún error. Un reporte es de una tienda.
 *
 * El guard es quien lo verifica: `TenantGuard` lee este `storeUuid` de los
 * argumentos y comprueba que la membresía lo abra antes de que la consulta
 * llegue al servicio. Ver docs/multi-tenant.md.
 */
@ArgsType()
export class StoreReportArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Acota a una sucursal. Sin ella, todas las de la tienda. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  /**
   * Desde, inclusive, en `YYYY-MM-DD` y en la zona de la tienda.
   *
   * Sin rango se usa el mes en curso, que es lo que se quiere ver casi siempre.
   */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  from?: string;

  /** Hasta, inclusive. El día entra entero: se compara por fecha, no por hora. */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  to?: string;
}

/** Rangos con un tope de filas: productos, deudores, proveedores. */
@ArgsType()
export class StoreReportTopArgs extends StoreReportArgs {
  /**
   * Cuántas filas devolver.
   *
   * Con tope y no completo: "los más vendidos" son diez o veinte, y un catálogo
   * de tres mil variantes servido entero cuelga la pantalla que lo pinta.
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 10 })
  limit: number;
}

/**
 * Existencias: es una foto de hoy, no de un rango.
 *
 * Hereda el rango igualmente porque `daysWithoutMovement` sí mira hacia atrás,
 * pero los saldos son los actuales: no hay histórico de existencias por fecha.
 */
@ArgsType()
export class StoreInventoryReportArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  /** Días sin salida para considerar que una variante no rota. */
  @IsOptional()
  @IsInt()
  @Min(7)
  @Max(365)
  @Field(() => Int, { defaultValue: 60 })
  staleDays: number;

  /** Tope de filas de las dos listas: stock bajo y sin rotación. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 20 })
  limit: number;
}

/** Serie mensual del negocio. */
@ArgsType()
export class StoreSalesTrendArgs {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  /** Meses hacia atrás, contando el actual. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(36)
  @Field(() => Int, { defaultValue: 12 })
  months: number;
}

/** Fiado: el saldo es de hoy; el rango solo acota lo fiado y lo abonado. */
@ArgsType()
export class StoreCreditReportArgs extends StoreReportArgs {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 10 })
  limit: number;
}
