import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

/**
 * Una fila de la pizarra de reparto.
 *
 * Lleva **a dónde va, quién la lleva y para cuándo** en la misma línea, que
 * son las tres cosas que se cruzan al repartir el trabajo de la mañana. El
 * detalle de qué va dentro está una pulsación más adentro.
 */
@ObjectType()
export class DeliveryRow {
  @Field(() => String) uuid: string;
  @Field(() => String) deliveryNumber: string;
  @Field(() => String) type: string;
  @Field(() => String) status: string;
  @Field(() => String) paymentStatus: string;

  @Field(() => String, { nullable: true }) branchName: string | null;
  @Field(() => String, { nullable: true }) customerUuid: string | null;
  @Field(() => String, { nullable: true }) customerName: string | null;
  @Field(() => String, { nullable: true }) recipientName: string | null;
  @Field(() => String, { nullable: true }) recipientPhone: string | null;
  @Field(() => String, { nullable: true }) address: string | null;
  @Field(() => String, { nullable: true }) city: string | null;
  @Field(() => String, { nullable: true }) reference: string | null;
  @Field(() => Float, { nullable: true }) latitude: number | null;
  @Field(() => Float, { nullable: true }) longitude: number | null;

  @Field(() => String, { nullable: true }) saleUuid: string | null;
  @Field(() => String, { nullable: true }) saleNumber: string | null;
  /** El total de la venta que se despacha. */
  @Field(() => Float, { nullable: true }) saleTotal: number | null;
  /** Lo que la venta dejó a deber: es lo que el repartidor tiene que cobrar. */
  @Field(() => Float) amountToCollect: number;

  @Field(() => String, { nullable: true }) courierUuid: string | null;
  @Field(() => String, { nullable: true }) courierName: string | null;
  @Field(() => String, { nullable: true }) createdByName: string | null;

  @Field(() => Int) itemCount: number;
  @Field(() => Float) totalQuantity: number;

  @Field(() => Date, { nullable: true }) scheduledAt: Date | null;
  @Field(() => Date, { nullable: true }) preparedAt: Date | null;
  @Field(() => Date, { nullable: true }) shippedAt: Date | null;
  @Field(() => Date, { nullable: true }) deliveredAt: Date | null;
  @Field(() => Date, { nullable: true }) failedAt: Date | null;
  @Field(() => Date, { nullable: true }) cancelledAt: Date | null;
  @Field(() => Date) createdAt: Date;

  /**
   * Minutos de atraso sobre la hora prometida. Negativo es lo que falta.
   *
   * Lo calcula el servidor: con el reloj del cliente mal puesto, una entrega
   * atrasada se vería a tiempo, que es justo el error que nadie detecta.
   */
  @Field(() => Int, { nullable: true }) minutesLate: number | null;
  /** Minutos desde que se creó hasta que se entregó. Mide el servicio. */
  @Field(() => Int, { nullable: true }) minutesToDeliver: number | null;
  /** true si sigue abierta: ni entregada, ni cancelada, ni devuelta. */
  @Field(() => Boolean) isOpen: boolean;
}

/** La pizarra con sus totales. */
@ObjectType()
export class DeliveriesView {
  @Field(() => [DeliveryRow]) data: DeliveryRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /**
   * Los totales son de **todo el filtro**, no de la página.
   *
   * "Tengo 12 atrasadas" cambiando al pasar a la página dos no es un total.
   */
  @Field(() => Int) openCount: number;
  @Field(() => Int) overdueCount: number;
  @Field(() => Int) unassignedCount: number;
  /** Plata en la calle: lo que falta cobrar de las contra entrega abiertas. */
  @Field(() => Float) pendingToCollect: number;
}

/** Un artículo de la entrega. */
@ObjectType()
export class DeliveryLineRow {
  @Field(() => String) variantUuid: string;
  @Field(() => String) productName: string;
  @Field(() => String, { nullable: true }) variantName: string | null;
  @Field(() => String, { nullable: true }) sku: string | null;
  @Field(() => String, { nullable: true }) unit: string | null;
  @Field(() => Float) quantity: number;
  /** Cuánto pidió la venta, para ver si este viaje lleva todo o una parte. */
  @Field(() => Float, { nullable: true }) soldQuantity: number | null;
}

/** Un paso del recorrido. */
@ObjectType()
export class DeliveryEventRow {
  @Field(() => Date) createdAt: Date;
  @Field(() => String, { nullable: true }) fromStatus: string | null;
  @Field(() => String) toStatus: string;
  @Field(() => String, { nullable: true }) reason: string | null;
  @Field(() => String, { nullable: true }) userName: string | null;
  /** Minutos que pasó en el estado anterior. Dice dónde se atasca el reparto. */
  @Field(() => Int, { nullable: true }) minutesInPrevious: number | null;
}

/** La ficha completa de una entrega. */
@ObjectType()
export class DeliveryDetail {
  @Field(() => DeliveryRow) delivery: DeliveryRow;
  @Field(() => [DeliveryLineRow]) lines: DeliveryLineRow[];
  @Field(() => [DeliveryEventRow]) timeline: DeliveryEventRow[];
  /** Los estados a los que se puede pasar desde aquí. Los decide el servidor. */
  @Field(() => [String]) nextStatuses: string[];
  /**
   * Otras entregas del mismo cliente que siguen abiertas.
   *
   * Es lo que permite juntar dos viajes al mismo sitio en uno, que es el
   * ahorro más grande que tiene un reparto de barrio.
   */
  @Field(() => Int) otherOpenForCustomer: number;
}

/** Un tramo del reparto por estado. */
@ObjectType()
export class DeliveryStatusCount {
  @Field(() => String) status: string;
  @Field(() => Int) count: number;
  @Field(() => Float) amountToCollect: number;
}

/** Cómo va un repartidor. */
@ObjectType()
export class CourierRow {
  @Field(() => String, { nullable: true }) uuid: string | null;
  @Field(() => String) name: string;
  /** Lo que lleva encima ahora mismo. */
  @Field(() => Int) openCount: number;
  @Field(() => Int) overdueCount: number;
  @Field(() => Int) deliveredCount: number;
  @Field(() => Int) failedCount: number;
  /** Cuánto tarda de media desde que sale hasta que entrega. */
  @Field(() => Float, { nullable: true }) averageMinutes: number | null;
  /** Plata que trae encima sin liquidar. */
  @Field(() => Float) pendingToCollect: number;
}

/** El resumen del reparto. */
@ObjectType()
export class DeliverySummary {
  @Field(() => Int) openCount: number;
  @Field(() => Int) todayCount: number;
  @Field(() => Int) overdueCount: number;
  @Field(() => Int) unassignedCount: number;
  @Field(() => Int) unscheduledCount: number;
  @Field(() => Int) deliveredToday: number;
  @Field(() => Int) failedToday: number;
  @Field(() => Float) pendingToCollect: number;

  /**
   * Cuánto tarda una entrega de media, en minutos.
   *
   * Sobre las **ya entregadas** del rango: una que lleva tres días en la calle
   * todavía no tiene duración, y contarla como cero haría que el reparto
   * pareciera instantáneo justo cuando está atascado.
   */
  @Field(() => Float, { nullable: true }) averageMinutesToDeliver:
    number | null;
  /** De cada cien que salieron, cuántas fallaron. */
  @Field(() => Float, { nullable: true }) failureRate: number | null;
  /** De las entregadas con fecha prometida, cuántas llegaron a tiempo. */
  @Field(() => Float, { nullable: true }) onTimeRate: number | null;

  @Field(() => [DeliveryStatusCount]) byStatus: DeliveryStatusCount[];
  @Field(() => [CourierRow]) couriers: CourierRow[];
}
