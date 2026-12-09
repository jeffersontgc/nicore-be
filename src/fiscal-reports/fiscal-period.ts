export interface MonthRange {
  /** Primer día del mes (`YYYY-MM-DD`), inclusive. */
  from: string;
  /** Primer día del mes siguiente (`YYYY-MM-DD`), exclusivo. */
  to: string;
  /** Último día del mes (`YYYY-MM-DD`), inclusive. */
  lastDay: string;
}

const pad = (value: number): string => String(value).padStart(2, '0');

/** Rango `[from, to)` de un mes natural, en fechas de calendario. */
export const monthRange = (year: number, month: number): MonthRange => {
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    from: `${year}-${pad(month)}-01`,
    to: `${nextYear}-${pad(nextMonth)}-01`,
    lastDay: `${year}-${pad(month)}-${pad(daysInMonth)}`,
  };
};
