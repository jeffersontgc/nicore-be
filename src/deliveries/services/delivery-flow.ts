import { BadRequestException } from '@nestjs/common';

import { DeliveryStatus, DeliveryType } from '../../utils/enums';

/**
 * El recorrido de una entrega.
 *
 * Vive en su propio archivo y no dentro del servicio porque lo consultan dos
 * lados: la mutación que avanza el estado y la ficha, que le enseña al usuario
 * los botones que de verdad va a poder pulsar. Con la regla escrita en el
 * servicio, la pantalla tendría que adivinarla — y adivinaría distinto.
 */
const FLOW: Record<DeliveryStatus, DeliveryStatus[]> = {
  [DeliveryStatus.PENDING]: [
    DeliveryStatus.PREPARING,
    DeliveryStatus.READY,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.PREPARING]: [DeliveryStatus.READY, DeliveryStatus.CANCELLED],
  // `READY → DELIVERED` sin pasar por la calle está permitido a propósito: en
  // una pulpería el muchacho sale y vuelve, y obligar a marcar la salida sería
  // un toque más que nadie da. Cuando sí se marca, `shipped_at` queda escrito
  // y el tiempo en ruta se puede medir; cuando no, queda nulo y se sabe por qué.
  [DeliveryStatus.READY]: [
    DeliveryStatus.IN_TRANSIT,
    DeliveryStatus.DELIVERED,
    DeliveryStatus.CANCELLED,
  ],
  [DeliveryStatus.IN_TRANSIT]: [
    DeliveryStatus.DELIVERED,
    DeliveryStatus.FAILED,
  ],
  // Una entrega hecha todavía puede volver: el cliente abre la caja y no era.
  [DeliveryStatus.DELIVERED]: [DeliveryStatus.RETURNED],
  // Fallar no es el final: casi siempre se reintenta al día siguiente.
  [DeliveryStatus.FAILED]: [
    DeliveryStatus.IN_TRANSIT,
    DeliveryStatus.CANCELLED,
    DeliveryStatus.RETURNED,
  ],
  [DeliveryStatus.CANCELLED]: [],
  [DeliveryStatus.RETURNED]: [],
};

/** Los estados en los que la entrega ya no es trabajo pendiente. */
export const CLOSED_STATUSES: DeliveryStatus[] = [
  DeliveryStatus.DELIVERED,
  DeliveryStatus.CANCELLED,
  DeliveryStatus.RETURNED,
];

/** Los que exigen decir qué pasó. */
const NEEDS_REASON: DeliveryStatus[] = [
  DeliveryStatus.FAILED,
  DeliveryStatus.CANCELLED,
  DeliveryStatus.RETURNED,
];

/**
 * A dónde puede ir esta entrega.
 *
 * El tipo recorta la lista: en un retiro en tienda no existe "salió a reparto"
 * porque nadie sale, y ofrecerlo sería ofrecer un paso que ensucia el
 * historial con una salida que no ocurrió.
 */
export const nextStatuses = (
  status: DeliveryStatus,
  type: DeliveryType,
): DeliveryStatus[] => {
  const allowed = FLOW[status] ?? [];
  if (type === DeliveryType.PICKUP) {
    return allowed.filter((next) => next !== DeliveryStatus.IN_TRANSIT);
  }
  return allowed;
};

/** Cómo se dice cada estado en el mensaje de error. */
const LABEL: Record<DeliveryStatus, string> = {
  [DeliveryStatus.PENDING]: 'pendiente',
  [DeliveryStatus.PREPARING]: 'en preparación',
  [DeliveryStatus.READY]: 'lista',
  [DeliveryStatus.IN_TRANSIT]: 'en ruta',
  [DeliveryStatus.DELIVERED]: 'entregada',
  [DeliveryStatus.FAILED]: 'fallida',
  [DeliveryStatus.CANCELLED]: 'cancelada',
  [DeliveryStatus.RETURNED]: 'devuelta',
};

/**
 * Comprueba el paso y explica por qué no, cuando no.
 *
 * El mensaje dice **a dónde sí se puede ir**, no solo que el paso está mal:
 * un "no se permite" a secas deja al usuario probando botones.
 */
export const assertTransition = (
  from: DeliveryStatus,
  to: DeliveryStatus,
  type: DeliveryType,
  reason: string | undefined,
): void => {
  if (from === to) {
    throw new BadRequestException(`La entrega ya está ${LABEL[from]}.`);
  }

  const allowed = nextStatuses(from, type);
  if (!allowed.includes(to)) {
    if (allowed.length === 0) {
      throw new BadRequestException(
        `La entrega está ${LABEL[from]} y ya no se puede mover.`,
      );
    }
    throw new BadRequestException(
      `Una entrega ${LABEL[from]} no puede pasar a ${LABEL[to]}. Desde aquí solo se puede: ${allowed
        .map((status) => LABEL[status])
        .join(', ')}.`,
    );
  }

  if (NEEDS_REASON.includes(to) && !reason?.trim()) {
    throw new BadRequestException(
      `Para marcarla ${LABEL[to]} hace falta decir qué pasó. Es lo único que permite arreglarlo la próxima vez.`,
    );
  }
};

/** La columna de fecha que cada estado deja escrita. */
export const STAMP: Partial<Record<DeliveryStatus, string>> = {
  [DeliveryStatus.READY]: 'prepared_at',
  [DeliveryStatus.IN_TRANSIT]: 'shipped_at',
  [DeliveryStatus.DELIVERED]: 'delivered_at',
  [DeliveryStatus.FAILED]: 'failed_at',
  [DeliveryStatus.CANCELLED]: 'cancelled_at',
};

export const statusLabel = (status: DeliveryStatus): string => LABEL[status];
