/**
 * Las filas de un `UPDATE` o `DELETE … RETURNING`.
 *
 * **TypeORM no devuelve lo mismo según la sentencia.** Para `INSERT` y `SELECT`
 * devuelve las filas sueltas; para `UPDATE` y `DELETE` devuelve
 * `[filas, contador]`. Un `.length` directo sobre el resultado de un `UPDATE`
 * da entonces **siempre 2**, y `resultado[0].campo` lee una propiedad de un
 * arreglo —`undefined`—.
 *
 * Los dos síntomas son silenciosos y caros:
 *
 * - En cobranza, el resumen decía que había marcado dos cargos vencidos cuando
 *   no había marcado ninguno.
 * - En comisiones, aprobar cinco comisiones de 165 córdobas informaba
 *   "2 comisiones por 0.00" y no contabilizaba nada: `[filas, contador]` tiene
 *   dos elementos y ninguno de los dos tiene `commission_amount`.
 *
 * Vive aquí y no como un método privado de cada servicio porque es una regla del
 * ORM, no de un módulo, y tenerla escrita en tres sitios garantiza que un día
 * solo se corrija en dos.
 */
export const returnedRows = <T>(result: unknown): T[] => {
  if (!Array.isArray(result)) return [];

  // La forma de `UPDATE`/`DELETE`: el primer elemento es el arreglo de filas.
  const [first] = result as [unknown, number?];
  if (Array.isArray(first)) return first as T[];

  // La forma de `INSERT`/`SELECT`: ya son las filas.
  return result as T[];
};

/** Cuántas filas tocó la sentencia. */
export const affectedRows = (result: unknown): number =>
  returnedRows(result).length;
