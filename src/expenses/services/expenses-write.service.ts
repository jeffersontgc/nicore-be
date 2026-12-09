import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  formatWithholdingMoney,
  IrWithholdingsService,
} from '../../ir-withholdings/services/ir-withholdings.service';
import { IrWithholdingSourceType } from '../../utils/enums';
import { loadCatalogTaxes } from '../../stores/fiscal/purchase-vat.queries';
import {
  allocateVatAdjustment,
  CatalogTax,
  computeLineTaxes,
  LineTaxRow,
  resolveVatCreditStatus,
  sumTaxAmounts,
} from '../../stores/fiscal/purchase-vat.rules';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import {
  CashMovementType,
  DocumentType,
  ExpensePaymentStatus,
  ExpenseStatus,
  PaymentMethodType,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import {
  CreateExpenseInput,
  ExpenseCategoryInput,
  ExpenseLineInput,
  PayExpenseInput,
  UpdateExpenseInput,
} from '../dto/expense.input';
import { refreshExpensePaymentTotals } from './expense-totals.queries';
import {
  ADJUSTMENT_NEEDS_LINES_MESSAGE,
  loadStoreVatContext,
  loadSupplierVatInfo,
  resolveVendorDocumentDate,
  resolveVendorSnapshot,
} from './expense-vat.helpers';

/** Un gasto ya cargado, con lo justo para decidir sobre él. */
interface LoadedExpense {
  id: number;
  uuid: string;
  branchId: number | null;
  number: string;
  status: ExpenseStatus;
  total: number;
  paidTotal: number;
  outstanding: number;
}

/** Una línea con las cuentas ya hechas. */
interface ComputedLine {
  categoryId: number;
  description: string | null;
  quantity: number;
  unitAmount: number;
  taxAmount: number;
  subtotal: number;
  total: number;
  /** Una fila por impuesto del catálogo, con el ajuste ya repartido. */
  taxes: LineTaxRow[];
}

/** Lo fiscal de un gasto antes de editarlo. */
interface FiscalState {
  expenseId: number;
  supplierId: number | null;
  vendorTaxId: string | null;
  vendorName: string | null;
}

/** `Servicios básicos` → `SERVICIOS-BASICOS`. */
const toCode = (value: string, max = 60): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, max) || 'GASTO';

const money = (value: number): number => Number(value.toFixed(2));

/**
 * La escritura de gastos.
 *
 * Separado de `ExpensesService`, que solo lee. Aquí vive el ciclo: apuntar el
 * gasto, aprobarlo, pagarlo y cancelarlo, más el mantenimiento de las
 * categorías.
 *
 * Tres reglas gobiernan todo lo que hay aquí:
 *
 * - **El gasto nace en borrador y aprobar es una decisión aparte.** Lo apunta
 *   quien recibe el papel en el mostrador; lo aprueba el dueño. Fundirlo en un
 *   paso quitaría el único control que tiene sobre lo que se gasta.
 * - **Pagar en efectivo sale de la caja abierta**, con su `WITHDRAWAL`. Plata
 *   que sale de la gaveta sin quedar registrada hace que el arqueo de la noche
 *   salga corto y nadie sepa por qué.
 * - **Los totales se recalculan del detalle, no se aceptan.** El cliente manda
 *   cantidades e impuestos; el importe lo suma el servidor. Un total que llega
 *   de fuera es un total que puede no cuadrar con sus líneas.
 */
@Injectable()
export class ExpensesWriteService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly sequences: DocumentSequencesService,
    private readonly sessions: CashSessionsService,
    private readonly irWithholdings: IrWithholdingsService,
  ) {}

  // ─── Alta ─────────────────────────────────────────────────────────────────

  async create(
    scope: TenantScope,
    userId: number,
    input: CreateExpenseInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    if (input.lines.length === 0) {
      throw new BadRequestException(
        'El gasto necesita al menos una línea: sin ella no se sabe en qué se gastó.',
      );
    }
    // Un gasto en borrador es editable y su base cambiaría: la retención se
    // pide solo junto con un pago.
    if (input.irWithholding && !(input.paidNow && input.paidNow > 0)) {
      throw new BadRequestException(
        'La retención se aplica al pagar el gasto.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const branchId = input.branchUuid
        ? await this.branchId(manager, storeId, input.branchUuid)
        : null;
      const supplierId = input.supplierUuid
        ? await this.supplierId(manager, storeId, input.supplierUuid)
        : null;
      const employeeId = input.employeeUuid
        ? await this.employeeId(manager, storeId, input.employeeUuid)
        : null;

      const taxAdjustment = money(input.taxAdjustment ?? 0);
      const lines = await this.computeLines(
        manager,
        storeId,
        input.lines,
        taxAdjustment,
      );
      const subtotal = money(lines.reduce((sum, l) => sum + l.subtotal, 0));
      const taxTotal = money(lines.reduce((sum, l) => sum + l.taxAmount, 0));
      const total = money(subtotal + taxTotal);

      const supplier = supplierId
        ? await loadSupplierVatInfo(manager, supplierId)
        : null;
      const vendor = resolveVendorSnapshot({
        typedTaxId: input.vendorTaxId,
        typedName: input.vendorName,
        storedTaxId: null,
        storedName: null,
        hasSupplierChanged: false,
        supplier,
      });
      const vendorDocumentDate = resolveVendorDocumentDate(
        input.vendorDocumentDate ?? null,
        input.expenseDate,
      );
      const storeVat = await loadStoreVatContext(manager, storeId);
      const vatCreditStatus = resolveVatCreditStatus({
        vatTotal: taxTotal,
        storeTaxEnabled: storeVat.taxEnabled,
        storeRegime: storeVat.regime,
        supplierRegime: supplier?.regime ?? null,
        supplierTaxId: vendor.taxId,
        documentNumber: input.vendorReference?.trim() || null,
      });

      if (total <= 0) {
        throw new BadRequestException(
          'Un gasto de cero no se puede registrar: si no costó nada, no es un gasto.',
        );
      }

      // La secuencia va por sucursal, así que un gasto de tienda —sin sucursal—
      // se numera contra la principal: dos NULL no chocan en un índice único, y
      // sin sucursal la serie no se podría llevar.
      const sequenceBranch =
        branchId ?? (await this.mainBranchId(manager, storeId));

      const number = await this.sequences.next(
        manager,
        storeId,
        sequenceBranch,
        DocumentType.EXPENSE,
        'GAS-',
      );

      const [row] = await manager.query<Array<{ id: string; uuid: string }>>(
        `INSERT INTO expenses
           (uuid, store_id, store_branch_id, supplier_id, employee_id,
            created_by, expense_number, status, expense_date, due_date,
            currency_code, exchange_rate, subtotal, tax_total, total,
            paid_total, outstanding_amount, vendor_reference, description,
            vendor_document_date, vendor_tax_id, vendor_name, tax_adjustment,
            vat_credit_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::expense_status,
                 $9::date, $10::date, $11, 1,
                 $12::numeric, $13::numeric, $14::numeric, 0, $14::numeric,
                 $15, $16, $17::date, $18, $19, $20::numeric,
                 $21::vat_credit_status)
         RETURNING id, uuid::text AS uuid`,
        [
          uuidv4(),
          storeId,
          branchId,
          supplierId,
          employeeId,
          userId,
          number,
          ExpenseStatus.DRAFT,
          input.expenseDate,
          input.dueDate ?? null,
          await this.currency(manager, storeId),
          subtotal,
          taxTotal,
          total,
          input.vendorReference?.trim() || null,
          input.description?.trim() || null,
          vendorDocumentDate,
          vendor.taxId,
          vendor.name,
          taxAdjustment,
          vatCreditStatus,
        ],
      );

      const expenseId = Number(row.id);
      await this.writeLines(manager, expenseId, lines);

      // Pagar en el mismo acto aprueba el gasto: quien pone la plata ya lo
      // aprobó de hecho, y dejarlo en borrador con un pago encima sería un
      // estado que no describe nada.
      if (input.paidNow && input.paidNow > 0) {
        await manager.query(
          `UPDATE expenses SET status = $2::expense_status,
                  approved_by = $3, approved_at = CURRENT_TIMESTAMP
            WHERE id = $1`,
          [expenseId, ExpenseStatus.APPROVED, userId],
        );
        const withholding = input.irWithholding
          ? await this.irWithholdings.applyToExpense(manager, {
              documentId: expenseId,
              storeId,
              input: input.irWithholding,
              userId,
              withheldOn: input.expenseDate.slice(0, 10),
            })
          : null;
        const payable = money(total - (withholding?.amount ?? 0));
        if (withholding && input.paidNow > payable + 0.001) {
          throw new BadRequestException(
            `Del gasto ${number} quedan ${payable.toFixed(2)} por pagar y se intentó pagar ${input.paidNow.toFixed(2)}.`,
          );
        }
        await this.writePayment(manager, scope, {
          expenseId,
          number,
          storeId,
          amount: Math.min(input.paidNow, payable),
          methodUuid: input.paymentMethodUuid,
          userId,
          reference: input.vendorReference,
        });
        await this.refreshTotals(manager, expenseId);

        if (withholding) {
          return {
            status: 'ok',
            uuid: row.uuid,
            message: `Gasto ${number} registrado. Retención ${withholding.number} por ${formatWithholdingMoney(withholding.amount)}.`,
          };
        }
      }

      return {
        status: 'ok',
        uuid: row.uuid,
        message: `Gasto ${number} registrado.`,
      };
    });
  }

  // ─── Edición ──────────────────────────────────────────────────────────────

  /**
   * Corrige un gasto que todavía no se aprobó.
   *
   * Después de aprobado no se toca: el importe ya entró en el reporte y puede
   * tener pagos encima. Cambiarlo entonces movería una cifra que alguien ya
   * miró, y sin dejar rastro de que cambió.
   */
  async update(
    scope: TenantScope,
    input: UpdateExpenseInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const expense = await this.owned(manager, storeId, input.uuid);
      if (expense.status !== ExpenseStatus.DRAFT) {
        throw new BadRequestException(
          `El gasto ${expense.number} ya está aprobado y no se puede cambiar. Si está mal, cancelalo y registralo de nuevo.`,
        );
      }

      if (input.taxAdjustment !== undefined && !input.lines) {
        throw new BadRequestException(ADJUSTMENT_NEEDS_LINES_MESSAGE);
      }
      const before = await this.fiscalState(manager, expense.id);

      const patch: Record<string, unknown> = {};
      if (input.branchUuid !== undefined) {
        patch.store_branch_id = input.branchUuid
          ? await this.branchId(manager, storeId, input.branchUuid)
          : null;
      }
      if (input.supplierUuid !== undefined) {
        patch.supplier_id = input.supplierUuid
          ? await this.supplierId(manager, storeId, input.supplierUuid)
          : null;
      }
      if (input.employeeUuid !== undefined) {
        patch.employee_id = input.employeeUuid
          ? await this.employeeId(manager, storeId, input.employeeUuid)
          : null;
      }

      await manager.query(
        `UPDATE expenses SET
           store_branch_id  = CASE WHEN $2::boolean THEN $3::bigint
                                   ELSE store_branch_id END,
           supplier_id      = CASE WHEN $4::boolean THEN $5::bigint
                                   ELSE supplier_id END,
           employee_id      = CASE WHEN $6::boolean THEN $7::bigint
                                   ELSE employee_id END,
           expense_date     = coalesce($8::date, expense_date),
           due_date         = CASE WHEN $9::text IS NULL THEN due_date
                                   ELSE NULLIF($9, '')::date END,
           vendor_reference = CASE WHEN $10::text IS NULL THEN vendor_reference
                                   ELSE NULLIF(btrim($10), '') END,
           description      = CASE WHEN $11::text IS NULL THEN description
                                   ELSE NULLIF(btrim($11), '') END,
           updated_at       = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [
          expense.id,
          'store_branch_id' in patch,
          patch.store_branch_id ?? null,
          'supplier_id' in patch,
          patch.supplier_id ?? null,
          'employee_id' in patch,
          patch.employee_id ?? null,
          input.expenseDate ?? null,
          input.dueDate ?? null,
          input.vendorReference ?? null,
          input.description ?? null,
        ],
      );

      if (input.lines) {
        if (input.lines.length === 0) {
          throw new BadRequestException(
            'El gasto necesita al menos una línea.',
          );
        }
        const taxAdjustment = money(input.taxAdjustment ?? 0);
        const lines = await this.computeLines(
          manager,
          storeId,
          input.lines,
          taxAdjustment,
        );
        // Las filas de impuesto se borran en cascada con la línea.
        await manager.query(`DELETE FROM expense_items WHERE expense_id = $1`, [
          expense.id,
        ]);
        await this.writeLines(manager, expense.id, lines);
        await this.refreshTotals(manager, expense.id);
        await manager.query(
          `UPDATE expenses SET tax_adjustment = $2::numeric WHERE id = $1`,
          [expense.id, taxAdjustment],
        );
      }

      await this.refreshVendorAndVatStatus(manager, storeId, before, input);

      return {
        status: 'ok',
        uuid: expense.uuid,
        message: `Gasto ${expense.number} guardado.`,
      };
    });
  }

  // ─── Aprobar ──────────────────────────────────────────────────────────────

  /** El dueño da el visto bueno. Desde aquí el gasto ya cuenta. */
  async approve(
    scope: TenantScope,
    userId: number,
    uuid: string,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const expense = await this.owned(manager, storeId, uuid);
      if (expense.status !== ExpenseStatus.DRAFT) {
        throw new BadRequestException(
          `El gasto ${expense.number} ya no está en borrador.`,
        );
      }

      await manager.query(
        `UPDATE expenses
            SET status = $2::expense_status, approved_by = $3,
                approved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
          WHERE id = $1`,
        [expense.id, ExpenseStatus.APPROVED, userId],
      );

      return {
        status: 'ok',
        uuid: expense.uuid,
        message: `Gasto ${expense.number} aprobado.`,
      };
    });
  }

  // ─── Pagar ────────────────────────────────────────────────────────────────

  /**
   * Paga el gasto, entero o en parte.
   *
   * **En efectivo sale de la caja abierta.** Si no hay turno abierto se
   * rechaza: el efectivo saldría de la gaveta sin quedar registrado y el arqueo
   * de la noche saldría corto sin explicación.
   */
  async pay(
    scope: TenantScope,
    userId: number,
    input: PayExpenseInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const expense = await this.owned(manager, storeId, input.uuid, {
        lock: true,
      });

      if (expense.status === ExpenseStatus.DRAFT) {
        throw new BadRequestException(
          `El gasto ${expense.number} está en borrador. Hay que aprobarlo antes de pagarlo.`,
        );
      }
      if (expense.status === ExpenseStatus.CANCELLED) {
        throw new BadRequestException(
          `El gasto ${expense.number} está cancelado.`,
        );
      }
      if (expense.outstanding <= 0) {
        throw new BadRequestException(
          `El gasto ${expense.number} ya está pagado.`,
        );
      }

      if (input.amount < 0.01 && !input.irWithholding) {
        throw new BadRequestException(
          'El monto a pagar debe ser al menos 0.01.',
        );
      }

      // La retención va antes de validar el monto: baja lo que se le puede
      // pagar al proveedor.
      const withholding = input.irWithholding
        ? await this.irWithholdings.applyToExpense(manager, {
            documentId: expense.id,
            storeId,
            input: input.irWithholding,
            userId,
            withheldOn: await this.irWithholdings.todayInStore(
              manager,
              storeId,
              expense.branchId,
            ),
          })
        : null;
      const outstanding = money(
        expense.outstanding - (withholding?.amount ?? 0),
      );
      if (outstanding < 0) {
        throw new BadRequestException(
          `La retención (${formatWithholdingMoney(withholding?.amount ?? 0)}) es mayor que lo pendiente del gasto ${expense.number} (${expense.outstanding.toFixed(2)}).`,
        );
      }
      if (input.amount > outstanding + 0.001) {
        throw new BadRequestException(
          `Del gasto ${expense.number} quedan ${outstanding.toFixed(2)} por pagar y se intentó pagar ${input.amount.toFixed(2)}.`,
        );
      }

      // Con monto 0 (solo retención) no hay pago ni movimiento de caja.
      if (input.amount > 0) {
        await this.writePayment(manager, scope, {
          expenseId: expense.id,
          number: expense.number,
          storeId,
          amount: input.amount,
          methodUuid: input.paymentMethodUuid,
          userId,
          reference: input.reference,
        });
      }

      const left = await this.refreshTotals(manager, expense.id);
      const withholdingNote = withholding
        ? ` Retención ${withholding.number} por ${formatWithholdingMoney(withholding.amount)}.`
        : '';

      return {
        status: 'ok',
        uuid: expense.uuid,
        message:
          (left <= 0
            ? `Gasto ${expense.number} pagado.`
            : `Abonado. Quedan ${left.toFixed(2)} por pagar.`) +
          withholdingNote,
      };
    });
  }

  // ─── Cancelar ─────────────────────────────────────────────────────────────

  /**
   * Cancela el gasto.
   *
   * **Solo sin pagos aplicados.** Con plata ya entregada, cancelar dejaría el
   * pago sin documento que lo explique; ahí lo que corresponde es registrar la
   * devolución, no borrar el gasto.
   *
   * Se marca como cancelado y se borra en blando, no se elimina: el número de
   * la serie tiene que seguir existiendo para que no quede un hueco.
   */
  async cancel(
    scope: TenantScope,
    userId: number,
    uuid: string,
    reason: string,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const expense = await this.owned(manager, storeId, uuid, {
        lock: true,
      });

      if (expense.status === ExpenseStatus.CANCELLED) {
        throw new BadRequestException('Ese gasto ya estaba cancelado.');
      }
      if (expense.paidTotal > 0) {
        throw new BadRequestException(
          `El gasto ${expense.number} ya tiene ${expense.paidTotal.toFixed(2)} pagados. Cancelarlo dejaría ese pago sin documento que lo explique.`,
        );
      }

      // Un gasto con solo retención (paidTotal 0, pagado por el neto con
      // `payExpense(amount: 0)`) sí puede cancelarse: su retención activa se
      // anula con él.
      await this.irWithholdings.voidActiveForDocument(manager, {
        sourceType: IrWithholdingSourceType.EXPENSE,
        documentId: expense.id,
        reason: `Gasto cancelado: ${reason.trim()}`,
        userId,
        voidedOn: await this.irWithholdings.todayInStore(
          manager,
          storeId,
          expense.branchId,
        ),
      });

      // Lo pendiente se pone en cero: un gasto cancelado no es una deuda, y
      // dejar el importe ahí lo haría sumar en "lo que falta pagar" para
      // siempre. El total se conserva, que es lo que documenta qué se anuló.
      await manager.query(
        `UPDATE expenses
            SET status = $2::expense_status,
                outstanding_amount = 0,
                description = coalesce(description || ' · ', '') || $3,
                updated_at = CURRENT_TIMESTAMP
          WHERE id = $1`,
        [expense.id, ExpenseStatus.CANCELLED, `Cancelado: ${reason.trim()}`],
      );

      return {
        status: 'ok',
        uuid: expense.uuid,
        message: `Gasto ${expense.number} cancelado.`,
      };
    });
  }

  // ─── Categorías ───────────────────────────────────────────────────────────

  /**
   * Crea o corrige una categoría.
   *
   * Una sola mutación para las dos cosas porque el formulario es el mismo y la
   * diferencia es si llega uuid. Partirlo en dos daría dos entradas para la
   * misma pantalla.
   */
  async saveCategory(
    scope: TenantScope,
    input: ExpenseCategoryInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const name = input.name.trim();
    const code = (input.code?.trim() || toCode(name)).toUpperCase();

    if (!name) {
      throw new BadRequestException('La categoría necesita un nombre.');
    }

    return this.dataSource.transaction(async (manager) => {
      const [clash] = await manager.query<Array<{ uuid: string }>>(
        `SELECT uuid::text FROM expense_categories
          WHERE store_id = $1 AND (name = $2 OR code = $3)
            AND ($4::uuid IS NULL OR uuid <> $4::uuid)
          LIMIT 1`,
        [storeId, name, code, input.uuid ?? null],
      );
      if (clash) {
        throw new ConflictException(
          `Ya hay una categoría con ese nombre o código.`,
        );
      }

      if (input.uuid) {
        const rows = await manager.query<Array<{ id: string }>>(
          `UPDATE expense_categories
              SET name = $3, code = $4,
                  description = CASE WHEN $5::text IS NULL THEN description
                                     ELSE NULLIF(btrim($5), '') END,
                  is_active = coalesce($6::boolean, is_active)
            WHERE uuid = $1 AND store_id = $2
            RETURNING id`,
          [
            input.uuid,
            storeId,
            name,
            code,
            input.description ?? null,
            input.isActive ?? null,
          ],
        );
        if (rows.length === 0) {
          throw new NotFoundException(`Categoría ${input.uuid} no encontrada`);
        }
        return {
          status: 'ok',
          uuid: input.uuid,
          message: `${name} guardada.`,
        };
      }

      const [row] = await manager.query<Array<{ uuid: string }>>(
        `INSERT INTO expense_categories
           (uuid, store_id, name, code, description, is_active)
         VALUES ($1, $2, $3, $4, $5, coalesce($6::boolean, true))
         RETURNING uuid::text AS uuid`,
        [
          uuidv4(),
          storeId,
          name,
          code,
          input.description?.trim() || null,
          input.isActive ?? null,
        ],
      );

      return { status: 'ok', uuid: row.uuid, message: `${name} creada.` };
    });
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  /**
   * Escribe el pago y, si es en efectivo, lo saca de la caja abierta.
   *
   * Sin forma de pago se asume efectivo: es lo que ocurre casi siempre, y
   * tratarlo como "otro medio" dejaría el dinero fuera de la caja justo en el
   * caso más común.
   */
  private async writePayment(
    manager: EntityManager,
    scope: TenantScope,
    input: {
      expenseId: number;
      number: string;
      storeId: number;
      amount: number;
      methodUuid: string | undefined;
      userId: number;
      reference: string | undefined;
    },
  ): Promise<void> {
    const method = input.methodUuid
      ? await this.method(manager, input.storeId, input.methodUuid)
      : null;
    const isCash = method === null || method.type === PaymentMethodType.CASH;

    const session = isCash
      ? await this.sessions.currentSession(scope, input.userId)
      : null;

    if (isCash && !session) {
      throw new BadRequestException(
        'Para pagar en efectivo hace falta una caja abierta: la plata sale de la gaveta y tiene que quedar registrada.',
      );
    }

    const [payment] = await manager.query<Array<{ id: string }>>(
      `INSERT INTO expense_payments
         (uuid, expense_id, payment_method_id, cash_session_id, amount,
          currency_code, reference, status, paid_at, created_by)
       VALUES ($1, $2, $3, $4, $5::numeric, $6, $7,
               $8::expense_payment_status, CURRENT_TIMESTAMP, $9)
       RETURNING id`,
      [
        uuidv4(),
        input.expenseId,
        method?.id ?? null,
        session?.id ?? null,
        input.amount,
        await this.currency(manager, input.storeId),
        input.reference?.trim() || null,
        ExpensePaymentStatus.COMPLETED,
        input.userId,
      ],
    );

    if (session) {
      // El movimiento apunta al pago con `expense_payment_id`, igual que los de
      // venta apuntan con `sale_payment_id`. Antes el enlace iba solo por la
      // referencia, y eso dejaba este retiro indistinguible de uno que alguien
      // hiciera a mano: el motor de asientos lo habría contabilizado dos veces
      // —una por el pago del gasto y otra por el retiro— y el gasto saldría al
      // doble en el estado de resultados. La referencia se conserva porque es
      // lo que se busca a ojo cuando el arqueo no cuadra.
      await manager.query(
        `INSERT INTO cash_movements
           (uuid, cash_session_id, movement_type, amount, reference,
            description, created_by, expense_payment_id)
         VALUES ($1, $2, $3::cash_movement_type, $4::numeric, $5, $6, $7, $8)`,
        [
          uuidv4(),
          session.id,
          CashMovementType.WITHDRAWAL,
          input.amount,
          input.number,
          `Gasto · ${input.number}`,
          input.userId,
          Number(payment.id),
        ],
      );
    }

    void payment;
  }

  /**
   * Recalcula los totales del gasto desde su detalle.
   *
   * **Las dos cifras se leen de las filas, no de un contador aparte.** El
   * importe sale de las líneas y lo pagado de los pagos; llevar la cuenta a
   * mano en la fila del gasto significa dos fuentes para el mismo número, y dos
   * fuentes terminan discrepando el día que una escritura falla a mitad.
   *
   * Van en dos sentencias y no en una con `WITH`: la segunda necesita el
   * `total` que acaba de escribir la primera, y encadenarlas en la misma
   * sentencia la haría leer el valor viejo.
   */
  private async refreshTotals(
    manager: EntityManager,
    expenseId: number,
  ): Promise<number> {
    await manager.query(
      `UPDATE expenses e
          SET subtotal  = coalesce(detalle.subtotal, 0),
              tax_total = coalesce(detalle.impuesto, 0),
              total     = coalesce(detalle.subtotal, 0) + coalesce(detalle.impuesto, 0)
         FROM (
           SELECT sum(subtotal) AS subtotal, sum(tax_amount) AS impuesto
             FROM expense_items WHERE expense_id = $1
         ) detalle
        WHERE e.id = $1`,
      [expenseId],
    );

    return refreshExpensePaymentTotals(manager, expenseId);
  }

  /**
   * Calcula cada línea. El importe y el IVA los suma el servidor, no llegan de
   * fuera: el IVA sale de los impuestos del catálogo sobre el monto sin IVA, y
   * el ajuste de redondeo se reparte entre las filas gravadas.
   */
  private async computeLines(
    manager: EntityManager,
    storeId: number,
    lines: ExpenseLineInput[],
    taxAdjustment: number,
  ): Promise<ComputedLine[]> {
    const catalogTaxes = await loadCatalogTaxes(
      manager,
      storeId,
      lines.flatMap((line) => line.taxUuids ?? []),
    );

    const base: Array<
      Omit<ComputedLine, 'taxAmount' | 'total'> & {
        taxes: LineTaxRow[];
      }
    > = [];
    for (const line of lines) {
      const categoryId = await this.categoryId(
        manager,
        storeId,
        line.categoryUuid,
      );
      const quantity = line.quantity ?? 1;
      const unitAmount = line.unitAmount;
      const subtotal = money(quantity * unitAmount);
      const taxes: CatalogTax[] = (line.taxUuids ?? []).map((uuid) =>
        catalogTaxes.get(uuid)!,
      );

      base.push({
        categoryId,
        description: line.description?.trim() || null,
        quantity,
        unitAmount,
        subtotal,
        taxes: computeLineTaxes(subtotal, taxes),
      });
    }

    const adjusted = allocateVatAdjustment(base, taxAdjustment);
    return base.map((line, index) => {
      const taxes = adjusted[index].taxes;
      const taxAmount = sumTaxAmounts(taxes);
      return {
        ...line,
        taxes,
        taxAmount,
        total: money(line.subtotal + taxAmount),
      };
    });
  }

  private async writeLines(
    manager: EntityManager,
    expenseId: number,
    lines: ComputedLine[],
  ): Promise<void> {
    for (const line of lines) {
      const [item] = await manager.query<Array<{ id: string }>>(
        `INSERT INTO expense_items
           (expense_id, expense_category_id, description, quantity,
            unit_amount, tax_amount, subtotal, total)
         VALUES ($1, $2, $3, $4::numeric, $5::numeric, $6::numeric,
                 $7::numeric, $8::numeric)
         RETURNING id`,
        [
          expenseId,
          line.categoryId,
          line.description,
          line.quantity,
          line.unitAmount,
          line.taxAmount,
          line.subtotal,
          line.total,
        ],
      );

      // Una fila por impuesto aunque el monto sea 0 (exento): es el snapshot del
      // nombre, la tasa y el tipo con que se registró la línea.
      for (const tax of line.taxes) {
        await manager.query(
          `INSERT INTO expense_item_taxes
             (expense_item_id, tax_id, tax_name, tax_rate, tax_classification,
              tax_amount)
           VALUES ($1, $2, $3, $4::numeric, $5::tax_classification, $6::numeric)`,
          [
            Number(item.id),
            tax.taxId,
            tax.name,
            tax.rate,
            tax.classification,
            tax.amount,
          ],
        );
      }
    }
  }

  /** Lo fiscal del gasto antes de editarlo, para resolver qué cambia. */
  private async fiscalState(
    manager: EntityManager,
    expenseId: number,
  ): Promise<FiscalState> {
    const [row] = await manager.query<
      Array<{
        id: string;
        supplier_id: string | null;
        vendor_tax_id: string | null;
        vendor_name: string | null;
      }>
    >(
      `SELECT id, supplier_id, vendor_tax_id, vendor_name
         FROM expenses WHERE id = $1`,
      [expenseId],
    );
    return {
      expenseId,
      supplierId: row.supplier_id === null ? null : Number(row.supplier_id),
      vendorTaxId: row.vendor_tax_id,
      vendorName: row.vendor_name,
    };
  }

  /**
   * Tras editar: recalcula el snapshot del emisor, valida la fecha del papel y
   * congela de nuevo `vat_credit_status` con el IVA, el proveedor y el número
   * de documento resultantes. Va al final porque depende de `tax_total`, que
   * escribe `refreshTotals`.
   */
  private async refreshVendorAndVatStatus(
    manager: EntityManager,
    storeId: number,
    before: FiscalState,
    input: UpdateExpenseInput,
  ): Promise<void> {
    const [current] = await manager.query<
      Array<{
        supplier_id: string | null;
        expense_date: string;
        vendor_document_date: string | null;
        vendor_reference: string | null;
        tax_total: string;
      }>
    >(
      `SELECT supplier_id, expense_date::text AS expense_date,
              vendor_document_date::text AS vendor_document_date,
              vendor_reference, tax_total
         FROM expenses WHERE id = $1`,
      [before.expenseId],
    );

    const supplierId =
      current.supplier_id === null ? null : Number(current.supplier_id);
    const supplier = supplierId
      ? await loadSupplierVatInfo(manager, supplierId)
      : null;

    const vendor = resolveVendorSnapshot({
      typedTaxId: input.vendorTaxId,
      typedName: input.vendorName,
      storedTaxId: before.vendorTaxId,
      storedName: before.vendorName,
      hasSupplierChanged: supplierId !== before.supplierId,
      supplier,
    });

    const rawDocumentDate =
      input.vendorDocumentDate !== undefined
        ? input.vendorDocumentDate
        : current.vendor_document_date;
    const vendorDocumentDate = resolveVendorDocumentDate(
      rawDocumentDate,
      current.expense_date,
    );

    const storeVat = await loadStoreVatContext(manager, storeId);
    const vatCreditStatus = resolveVatCreditStatus({
      vatTotal: Number(current.tax_total),
      storeTaxEnabled: storeVat.taxEnabled,
      storeRegime: storeVat.regime,
      supplierRegime: supplier?.regime ?? null,
      supplierTaxId: vendor.taxId,
      documentNumber: current.vendor_reference,
    });

    await manager.query(
      `UPDATE expenses
          SET vendor_document_date = $2::date, vendor_tax_id = $3,
              vendor_name = $4, vat_credit_status = $5::vat_credit_status
        WHERE id = $1`,
      [
        before.expenseId,
        vendorDocumentDate,
        vendor.taxId,
        vendor.name,
        vatCreditStatus,
      ],
    );
  }

  private async owned(
    manager: EntityManager,
    storeId: number,
    uuid: string,
    options: { lock?: boolean } = {},
  ): Promise<LoadedExpense> {
    const [row] = await manager.query<Array<Record<string, string | null>>>(
      `SELECT id, uuid::text AS uuid, store_branch_id, expense_number,
              status::text AS status, total, paid_total, outstanding_amount
         FROM expenses
        WHERE uuid = $1 AND store_id = $2 AND deleted_at IS NULL${options.lock ? ' FOR UPDATE' : ''}`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException(`Gasto ${uuid} no encontrado`);

    return {
      id: Number(row.id),
      uuid: row.uuid as string,
      branchId:
        row.store_branch_id === null ? null : Number(row.store_branch_id),
      number: row.expense_number as string,
      status: row.status as ExpenseStatus,
      total: Number(row.total),
      paidTotal: Number(row.paid_total),
      outstanding: Number(row.outstanding_amount),
    };
  }

  private async branchId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ id: string }>>(
      `SELECT id FROM store_branches WHERE uuid = $1 AND store_id = $2`,
      [uuid, storeId],
    );
    if (!row) {
      throw new NotFoundException(`La sucursal ${uuid} no es de esta tienda.`);
    }
    return Number(row.id);
  }

  private async mainBranchId(
    manager: EntityManager,
    storeId: number,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ id: string }>>(
      `SELECT id FROM store_branches
        WHERE store_id = $1
        ORDER BY is_main DESC, id
        LIMIT 1`,
      [storeId],
    );
    if (!row) {
      throw new BadRequestException(
        'La tienda no tiene ninguna sucursal, y el gasto se numera por sucursal.',
      );
    }
    return Number(row.id);
  }

  private async supplierId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ id: string }>>(
      `SELECT id FROM suppliers
        WHERE uuid = $1 AND store_id = $2 AND deleted_at IS NULL`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException(`Proveedor ${uuid} no encontrado`);
    return Number(row.id);
  }

  private async employeeId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ id: string }>>(
      `SELECT id FROM employees WHERE uuid = $1 AND store_id = $2`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException(`Empleado ${uuid} no encontrado`);
    return Number(row.id);
  }

  private async categoryId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ id: string }>>(
      `SELECT id FROM expense_categories WHERE uuid = $1 AND store_id = $2`,
      [uuid, storeId],
    );
    if (!row) {
      throw new NotFoundException(`La categoría ${uuid} no es de esta tienda.`);
    }
    return Number(row.id);
  }

  private async method(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<{ id: number; type: PaymentMethodType }> {
    const [row] = await manager.query<
      Array<{ id: string; type: PaymentMethodType }>
    >(
      `SELECT id, type FROM payment_methods
        WHERE uuid = $1 AND store_id = $2 AND is_active`,
      [uuid, storeId],
    );
    if (!row) {
      throw new NotFoundException(`La forma de pago ${uuid} no está activa.`);
    }
    return { id: Number(row.id), type: row.type };
  }

  /** La moneda de la tienda. El gasto se guarda en la moneda en que se opera. */
  private async currency(
    manager: EntityManager,
    storeId: number,
  ): Promise<string> {
    const [row] = await manager.query<Array<{ code: string | null }>>(
      `SELECT currency_code AS code FROM stores WHERE id = $1`,
      [storeId],
    );
    return row?.code ?? 'NIO';
  }

  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar en qué tienda se registra el gasto.',
      );
    }
    return scope.requestedStoreId;
  }
}
