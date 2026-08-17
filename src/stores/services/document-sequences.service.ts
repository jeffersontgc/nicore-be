import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { DocumentType } from '../../utils/enums';

interface SequenceRow {
  prefix: string | null;
  current_number: string;
  padding: number;
}

/**
 * Numeración de documentos.
 *
 * Un servicio propio y no un método suelto dentro de ventas: la secuencia la
 * comparten recibos, facturas, órdenes y cotizaciones, y el día que compras
 * necesite numerar lo suyo va a pedir exactamente esto.
 *
 * **Recibe el `EntityManager` de quien lo llama.** No abre transacción propia:
 * si el número se reservara fuera de la transacción de la venta y la venta
 * fallara, quedaría un hueco en la numeración — y en una serie fiscal un hueco
 * hay que justificarlo.
 */
@Injectable()
export class DocumentSequencesService {
  /**
   * Reserva y devuelve el siguiente número, ya formateado.
   *
   * Es **una sola sentencia** a propósito. Leer el número, sumarle uno y
   * escribirlo en tres pasos deja la puerta abierta a que dos cajas de la misma
   * sucursal emitan el mismo recibo: entre la lectura y la escritura cabe la
   * otra transacción. El `INSERT … ON CONFLICT DO UPDATE` incrementa y devuelve
   * en el mismo golpe, y toma el bloqueo de fila por su cuenta.
   *
   * Se apoya en el índice único `(store_id, store_branch_id, document_type)`
   * del esquema inicial. Ojo con la sucursal nula: en Postgres dos NULL no
   * chocan en un índice único, así que la secuencia global de tienda no se
   * puede numerar por esta vía. El punto de venta siempre trae sucursal.
   */
  async next(
    manager: EntityManager,
    storeId: number,
    storeBranchId: number,
    documentType: DocumentType,
    prefix: string,
  ): Promise<string> {
    const [row] = await manager.query<SequenceRow[]>(
      `
      INSERT INTO document_sequences
        (store_id, store_branch_id, document_type, prefix, current_number, padding)
      VALUES ($1, $2, $3, $4, 1, 6)
      ON CONFLICT (store_id, store_branch_id, document_type)
      DO UPDATE SET current_number = document_sequences.current_number + 1,
                    updated_at     = CURRENT_TIMESTAMP
      RETURNING prefix, current_number, padding
      `,
      [storeId, storeBranchId, documentType, prefix],
    );

    const numero = String(row.current_number).padStart(row.padding, '0');
    return `${row.prefix ?? prefix}${numero}`;
  }
}
