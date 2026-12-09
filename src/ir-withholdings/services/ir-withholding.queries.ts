import { NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { FiscalRegime, IrWithholdingSourceType } from '../../utils/enums';

/** Lo único que necesitan estas consultas: ejecutar SQL (manager o data source). */
export type Queryable = Pick<EntityManager, 'query'>;

/** Un documento (compra o gasto) sobre el que se retiene. */
export interface WithholdingDocument {
  sourceType: IrWithholdingSourceType;
  id: number;
  uuid: string;
  storeId: number;
  branchId: number | null;
  /** `FC-…` o `GAS-…`. */
  number: string;
  supplierDocumentNumber: string | null;
  status: string;
  /** Base sin IVA ni ISC. */
  subtotal: number;
  total: number;
  paidTotal: number;
  withheldAmount: number;
  supplierId: number | null;
  supplierRegime: FiscalRegime | null;
  isSupplierExempt: boolean;
  supplierDefaultCode: string | null;
  partyName: string | null;
  /** RUC, o cédula si no hay RUC, o el RUC tecleado del gasto. */
  partyTaxId: string | null;
}

/** Una retención ya escrita. */
export interface WithholdingRecord {
  id: number;
  uuid: string;
  storeId: number;
  branchId: number | null;
  number: string;
  sourceType: IrWithholdingSourceType;
  purchaseId: number | null;
  expenseId: number | null;
  supplierId: number | null;
  partyName: string;
  partyTaxId: string;
  code: string;
  concept: string;
  rate: number;
  minimumBase: number | null;
  catalogVersion: string;
  documentSubtotal: number;
  baseAmount: number;
  amount: number;
  withheldOn: string;
  status: string;
}

type Row = Record<string, string | boolean | null>;

const nullableNumber = (value: string | null): number | null =>
  value === null ? null : Number(value);

const PURCHASE_SELECT = `
  SELECT d.id::text AS id, d.uuid::text AS uuid, d.store_id::text AS store_id,
         d.store_branch_id::text AS branch_id, d.purchase_number AS number,
         d.supplier_invoice_number AS supplier_document_number,
         d.status::text AS status, d.subtotal, d.total, d.paid_total,
         d.withheld_amount, sup.id::text AS supplier_id,
         sup.fiscal_regime::text AS supplier_regime,
         sup.is_ir_withholding_exempt AS is_supplier_exempt,
         sup.ir_withholding_code AS supplier_default_code,
         coalesce(NULLIF(btrim(d.supplier_name), ''),
                  NULLIF(btrim(sup.business_name), ''),
                  NULLIF(btrim(concat_ws(' ', sup.firstname, sup.lastname)), ''))
           AS party_name,
         coalesce(NULLIF(btrim(sup.tax_id), ''),
                  NULLIF(btrim(sup.identity_document), ''),
                  NULLIF(btrim(d.supplier_tax_id), '')) AS party_tax_id
    FROM purchases d
    JOIN suppliers sup ON sup.id = d.supplier_id
   WHERE d.store_id = $1`;

const EXPENSE_SELECT = `
  SELECT d.id::text AS id, d.uuid::text AS uuid, d.store_id::text AS store_id,
         d.store_branch_id::text AS branch_id, d.expense_number AS number,
         d.vendor_reference AS supplier_document_number,
         d.status::text AS status, d.subtotal, d.total, d.paid_total,
         d.withheld_amount, sup.id::text AS supplier_id,
         sup.fiscal_regime::text AS supplier_regime,
         coalesce(sup.is_ir_withholding_exempt, false) AS is_supplier_exempt,
         sup.ir_withholding_code AS supplier_default_code,
         coalesce(NULLIF(btrim(d.vendor_name), ''),
                  NULLIF(btrim(sup.business_name), ''),
                  NULLIF(btrim(concat_ws(' ', sup.firstname, sup.lastname)), ''))
           AS party_name,
         coalesce(NULLIF(btrim(sup.tax_id), ''),
                  NULLIF(btrim(sup.identity_document), ''),
                  NULLIF(btrim(d.vendor_tax_id), '')) AS party_tax_id
    FROM expenses d
    LEFT JOIN suppliers sup ON sup.id = d.supplier_id
   WHERE d.store_id = $1 AND d.deleted_at IS NULL`;

/** Carga el documento por id interno o por uuid, siempre dentro de la tienda. */
export const loadWithholdingDocument = async (
  db: Queryable,
  sourceType: IrWithholdingSourceType,
  storeId: number,
  ref: { id: number } | { uuid: string },
  options: { lock?: boolean } = {},
): Promise<WithholdingDocument> => {
  const base =
    sourceType === IrWithholdingSourceType.PURCHASE
      ? PURCHASE_SELECT
      : EXPENSE_SELECT;
  const filter = 'id' in ref ? 'd.id = $2' : 'd.uuid = $2::uuid';
  // `OF d`: bloquea solo el documento, no la fila del proveedor del JOIN.
  const lock = options.lock ? ' FOR UPDATE OF d' : '';
  const [row] = await db.query<Row[]>(`${base} AND ${filter}${lock}`, [
    storeId,
    'id' in ref ? ref.id : ref.uuid,
  ]);
  if (!row) {
    throw new NotFoundException(
      sourceType === IrWithholdingSourceType.PURCHASE
        ? 'Factura no encontrada'
        : 'Gasto no encontrado',
    );
  }

  return {
    sourceType,
    id: Number(row.id),
    uuid: row.uuid as string,
    storeId: Number(row.store_id),
    branchId: nullableNumber(row.branch_id as string | null),
    number: row.number as string,
    supplierDocumentNumber: row.supplier_document_number as string | null,
    status: row.status as string,
    subtotal: Number(row.subtotal),
    total: Number(row.total),
    paidTotal: Number(row.paid_total),
    withheldAmount: Number(row.withheld_amount),
    supplierId: nullableNumber(row.supplier_id as string | null),
    supplierRegime: row.supplier_regime as FiscalRegime | null,
    isSupplierExempt: row.is_supplier_exempt === true,
    supplierDefaultCode: row.supplier_default_code as string | null,
    partyName: row.party_name as string | null,
    partyTaxId: row.party_tax_id as string | null,
  };
};

const RECORD_COLUMNS = `
  w.id::text AS id, w.uuid::text AS uuid, w.store_id::text AS store_id,
  w.store_branch_id::text AS branch_id, w.withholding_number AS number,
  w.source_type::text AS source_type, w.purchase_id::text AS purchase_id,
  w.expense_id::text AS expense_id, w.supplier_id::text AS supplier_id,
  w.party_name, w.party_tax_id, w.code, w.concept, w.rate, w.minimum_base,
  w.catalog_version, w.document_subtotal, w.base_amount, w.amount,
  w.withheld_on::text AS withheld_on, w.status::text AS status`;

const toRecord = (row: Row): WithholdingRecord => ({
  id: Number(row.id),
  uuid: row.uuid as string,
  storeId: Number(row.store_id),
  branchId: nullableNumber(row.branch_id as string | null),
  number: row.number as string,
  sourceType: row.source_type as IrWithholdingSourceType,
  purchaseId: nullableNumber(row.purchase_id as string | null),
  expenseId: nullableNumber(row.expense_id as string | null),
  supplierId: nullableNumber(row.supplier_id as string | null),
  partyName: row.party_name as string,
  partyTaxId: row.party_tax_id as string,
  code: row.code as string,
  concept: row.concept as string,
  rate: Number(row.rate),
  minimumBase: nullableNumber(row.minimum_base as string | null),
  catalogVersion: row.catalog_version as string,
  documentSubtotal: Number(row.document_subtotal),
  baseAmount: Number(row.base_amount),
  amount: Number(row.amount),
  withheldOn: row.withheld_on as string,
  status: row.status as string,
});

/** La retención activa del documento, o `null`. Hay a lo sumo una (índice único). */
export const findActiveWithholding = async (
  db: Queryable,
  sourceType: IrWithholdingSourceType,
  documentId: number,
): Promise<WithholdingRecord | null> => {
  const column =
    sourceType === IrWithholdingSourceType.PURCHASE
      ? 'w.purchase_id'
      : 'w.expense_id';
  const [row] = await db.query<Row[]>(
    `SELECT ${RECORD_COLUMNS}
       FROM ir_withholdings w
      WHERE ${column} = $1 AND w.status = 'ACTIVE'`,
    [documentId],
  );
  return row ? toRecord(row) : null;
};

/**
 * Una retención de la tienda por uuid. Por defecto bloqueada para escribir
 * sobre ella; con `lock: false` es una lectura simple (para saber a qué
 * documento pertenece antes de bloquearlo: orden de locks documento → retención).
 */
export const lockWithholdingByUuid = async (
  db: Queryable,
  storeId: number,
  uuid: string,
  options: { lock?: boolean } = {},
): Promise<WithholdingRecord | null> => {
  const lock = options.lock === false ? '' : ' FOR UPDATE';
  const [row] = await db.query<Row[]>(
    `SELECT ${RECORD_COLUMNS}
       FROM ir_withholdings w
      WHERE w.uuid = $1::uuid AND w.store_id = $2${lock}`,
    [uuid, storeId],
  );
  return row ? toRecord(row) : null;
};

/**
 * La sucursal principal: la serie `RET-` es por tienda, y la secuencia se lleva
 * por sucursal, así que se numera siempre contra la misma (la que usan los
 * gastos).
 */
export const findMainBranchId = async (
  db: Queryable,
  storeId: number,
): Promise<number | null> => {
  const [row] = await db.query<Array<{ id: string }>>(
    `SELECT id FROM store_branches
      WHERE store_id = $1
      ORDER BY is_main DESC, id
      LIMIT 1`,
    [storeId],
  );
  return row ? Number(row.id) : null;
};

/** Hoy (`YYYY-MM-DD`) en la zona de la sucursal, o de la tienda sin sucursal. */
export const findTodayInStore = async (
  db: Queryable,
  storeId: number,
  branchId: number | null,
): Promise<string> => {
  const [row] = await db.query<Array<{ today: string }>>(
    `SELECT (now() AT TIME ZONE coalesce(NULLIF(bs.timezone, ''), s.timezone))
              ::date::text AS today
       FROM stores s
       LEFT JOIN branch_settings bs ON bs.store_branch_id = $2::bigint
      WHERE s.id = $1`,
    [storeId, branchId],
  );
  return row.today;
};

/**
 * Recalcula lo que depende de lo retenido en una compra: lo que queda a
 * crédito (`total − pagado − retenido`) y el estado. No toca una compra anulada.
 */
export const refreshPurchaseCredit = async (
  db: Queryable,
  purchaseId: number,
): Promise<void> => {
  await db.query(
    `UPDATE purchases
        SET credit_amount = total - paid_total - withheld_amount,
            status = CASE
              WHEN status = 'CANCELLED' THEN status
              WHEN total - paid_total - withheld_amount <= 0 THEN 'PAID'::purchase_status
              WHEN paid_total > 0 THEN 'PARTIALLY_PAID'::purchase_status
              ELSE 'CREDIT'::purchase_status
            END,
            updated_at = CURRENT_TIMESTAMP
      WHERE id = $1`,
    [purchaseId],
  );
};
