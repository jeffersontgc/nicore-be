import { ArgsType, Field, Int, registerEnumType } from '@nestjs/graphql';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

import { DeliveryPaymentStatus, DeliveryType } from '../../utils/enums';

/**
 * Sobre qué fecha filtra el rango.
 *
 * Las tres contestan preguntas distintas y confundirlas da resultados que
 * parecen erróneos: "lo prometido para esta semana" es `SCHEDULED`, "lo que
 * salió esta semana" es `DELIVERED` y "lo que se pidió esta semana" es
 * `CREATED`. Un solo campo de fecha obligaría a elegir una y perder las otras.
 */
export enum DeliveryDateField {
  SCHEDULED = 'SCHEDULED',
  DELIVERED = 'DELIVERED',
  CREATED = 'CREATED',
}

registerEnumType(DeliveryDateField, { name: 'DeliveryDateField' });

/** Cómo se ordena la pizarra. */
export enum DeliveryOrder {
  /** Lo prometido primero, y lo atrasado arriba. Es el orden de trabajo. */
  SCHEDULED = 'SCHEDULED',
  /** Lo último que entró. Para revisar lo que acaba de pasar. */
  NEWEST = 'NEWEST',
  /** Por cliente, para agrupar varios viajes al mismo sitio. */
  CUSTOMER = 'CUSTOMER',
  /** Por ciudad y barrio: es como se arma una ruta. */
  ROUTE = 'ROUTE',
}

registerEnumType(DeliveryOrder, { name: 'DeliveryOrder' });

/**
 * Los filtros de la pizarra de reparto.
 *
 * Son muchos a propósito. La misma tabla contesta "qué despacho ahora", "qué
 * lleva Pedro", "qué quedó atrasado", "qué falta cobrar" y "qué se entregó en
 * agosto en Managua", y cada una de esas preguntas es un cruce distinto de los
 * mismos cinco ejes: estado, tipo, cobro, quién y cuándo.
 */
@ArgsType()
export class FetchDeliveriesViewArgs {
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 20 })
  take: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  /** Número de entrega, número de venta, quien recibe, teléfono o dirección. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  search?: string;

  // ─── Los cinco ejes ───────────────────────────────────────────────────────

  /**
   * Varios estados a la vez.
   *
   * En lista y no un solo valor porque el trabajo del día son tres estados
   * juntos —por preparar, listo y en ruta— y con un desplegable de uno habría
   * que mirar la pantalla tres veces.
   */
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Field(() => [String], { nullable: true })
  statuses?: string[];

  @IsOptional()
  @IsEnum(DeliveryType)
  @Field(() => DeliveryType, { nullable: true })
  type?: DeliveryType;

  @IsOptional()
  @IsEnum(DeliveryPaymentStatus)
  @Field(() => DeliveryPaymentStatus, { nullable: true })
  paymentStatus?: DeliveryPaymentStatus;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  customerUuid?: string;

  /** Quién la lleva o la llevó. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  courierUuid?: string;

  // ─── Rango de fechas ──────────────────────────────────────────────────────

  @IsOptional()
  @IsEnum(DeliveryDateField)
  @Field(() => DeliveryDateField, { nullable: true })
  dateField?: DeliveryDateField;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;

  // ─── Atajos ───────────────────────────────────────────────────────────────

  /**
   * Solo lo que sigue abierto.
   *
   * Es el filtro con el que se entra: lo entregado, lo cancelado y lo devuelto
   * ya no es trabajo, y dejarlo en la lista la llena de ruido en una semana.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  openOnly?: boolean;

  /** Prometidas para hoy. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  todayOnly?: boolean;

  /** Se pasó la hora prometida y todavía no se entregó. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  overdueOnly?: boolean;

  /** Sin repartidor asignado: es la cola que hay que repartir. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  unassignedOnly?: boolean;

  /** Sin fecha prometida. Nadie sabe cuándo va, y por eso se olvida. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  unscheduledOnly?: boolean;

  /** Contra entrega todavía sin cobrar: es plata en la calle. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  pendingPaymentOnly?: boolean;

  /** Ciudad o barrio, para armar la ruta. */
  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  city?: string;

  /** Solo las que tienen coordenadas, para el mapa. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  withCoordinatesOnly?: boolean;

  @IsOptional()
  @IsEnum(DeliveryOrder)
  @Field(() => DeliveryOrder, { nullable: true })
  order?: DeliveryOrder;
}

/** El resumen del día. Comparte filtros con la lista para que cuadren. */
@ArgsType()
export class FetchDeliverySummaryArgs {
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  storeUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  courierUuid?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  from?: string;

  @IsOptional()
  @IsDateString()
  @Field(() => String, { nullable: true })
  to?: string;
}
