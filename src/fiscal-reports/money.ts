/** Redondea a 2 decimales; los `numeric` de pg llegan como string. */
export const money = (value: unknown): number =>
  Math.round(Number(value ?? 0) * 100) / 100;
