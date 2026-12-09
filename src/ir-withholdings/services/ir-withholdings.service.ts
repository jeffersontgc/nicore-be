import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { StoreFiscalProfileService } from '../../stores/services/store-fiscal-profile.service';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import { IR_WITHHOLDING_CATALOG_VERSION } from '../../stores/fiscal/ir-withholding.catalog';
import {
  calculateWithholdingAmount,
  DISABLED_REASON_TEXT,
  isBelowMinimum,
  proposeIrWithholding,
  resolveStoreWithholdingAvailability,
  roundHalfUp2,
  WithholdingProposal,
} from '../../stores/fiscal/ir-withholding.rules';
import { SupplierAccountService } from '../../suppliers/services/supplier-account.service';
import {
  DocumentType,
  IrWithholdingSourceType,
  IrWithholdingSuggestion,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { IrWithholdingInput } from '../dto/ir-withholding.input';
import { refreshExpensePaymentTotals } from '../../expenses/services/expense-totals.queries';
import {
  findActiveWithholding,
  findMainBranchId,
  findTodayInStore,
  loadWithholdingDocument,
  lockWithholdingByUuid,
  refreshPurchaseCredit,
  WithholdingDocument,
  WithholdingRecord,
} from './ir-withholding.queries';

/** Una retención recién escrita. */
export interface AppliedWithholding {
  id: number;
  uuid: string;
  number: string;
  amount: number;
}

/** Lo que cambió en una devolución de compra con retención activa. */
export interface ReissuedWithholding {
  /** La retención que se anuló (siempre hay una si hubo activa). */
  voided: WithholdingRecord | null;
  /** La que la reemplaza; nula si la base nueva quedó en 0 o bajo el mínimo. */
  issued: AppliedWithholding | null;
}

const MIN_REASON_LENGTH = 4;
const UNIQUE_VIOLATION = '23505';

/** `C$1,000.00`. Locale fijo: el texto de los errores no cambia con el servidor. */
export const formatWithholdingMoney = (value: number): string =>
  `C$${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

/**
 * Escritura de las retenciones IR que hace la tienda.
 *
 * Reglas que gobiernan todo lo que hay aquí:
 *
 * - **Una retención por documento y entera.** Nunca se prorratea por pago: un
 *   índice único parcial impide una segunda retención activa, así que un pago
 *   parcial no la duplica.
 * - **El monto no se edita.** Es siempre `round2(base × alícuota)`; lo
 *   editable es el código y la base.
 * - **Los métodos reciben el `EntityManager` del llamador.** La retención es
 *   parte de la misma transacción que la compra o el gasto: una constancia
 *   emitida para una factura que se cayó es un documento fiscal huérfano.
 *
 * No depende de compras ni de gastos (ellos dependen de este módulo): lee sus
 * tablas por SQL.
 */
@Injectable()
export class IrWithholdingsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly sequences: DocumentSequencesService,
    private readonly fiscalProfile: StoreFiscalProfileService,
    private readonly account: SupplierAccountService,
  ) {}

  /** Hoy en la zona de la sucursal (o de la tienda). */
  todayInStore(
    manager: EntityManager,
    storeId: number,
    branchId: number | null,
  ): Promise<string> {
    return findTodayInStore(manager, storeId, branchId);
  }

  applyToPurchase(
    manager: EntityManager,
    params: ApplyParams,
  ): Promise<AppliedWithholding> {
    return this.apply(manager, IrWithholdingSourceType.PURCHASE, params);
  }

  applyToExpense(
    manager: EntityManager,
    params: ApplyParams,
  ): Promise<AppliedWithholding> {
    return this.apply(manager, IrWithholdingSourceType.EXPENSE, params);
  }

  /**
   * Anula la retención activa del documento, si la hay, y deja su
   * `withheld_amount` en 0. No mueve la cuenta del proveedor: quien llama sabe
   * si corresponde (anular a mano sí; anular la factura no).
   */
  async voidActiveForDocument(
    manager: EntityManager,
    params: {
      sourceType: IrWithholdingSourceType;
      documentId: number;
      reason: string;
      userId: number;
      voidedOn: string;
    },
  ): Promise<WithholdingRecord | null> {
    const active = await findActiveWithholding(
      manager,
      params.sourceType,
      params.documentId,
    );
    if (!active) return null;
    await this.markVoided(manager, active, params);
    return active;
  }

  /**
   * Devolución de compra enlazada a una factura con retención activa: anula la
   * retención y reemite otra sobre la base reducida en proporción,
   * `base × (subtotal − Σ devuelto) / (subtotal − Σ devuelto antes)`, con
   * número nuevo y `replaces_withholding_id`. Si la base nueva queda en 0 o bajo
   * el mínimo, solo se anula.
   *
   * La proporción es contra lo devuelto antes y no contra el subtotal original
   * porque la retención activa puede ser ya una reemisión: reducir dos veces
   * sobre el original la achicaría de más.
   */
  async reissueForReturn(
    manager: EntityManager,
    params: {
      purchaseId: number;
      storeId: number;
      returnNumber: string;
      /** Subtotal de la devolución que se acaba de escribir. */
      returnSubtotal: number;
      userId: number;
      date: string;
    },
  ): Promise<ReissuedWithholding> {
    const active = await findActiveWithholding(
      manager,
      IrWithholdingSourceType.PURCHASE,
      params.purchaseId,
    );
    if (!active) return { voided: null, issued: null };

    const [sums] = await manager.query<Array<{ returned: string }>>(
      `SELECT coalesce(sum(subtotal), 0) AS returned
         FROM purchase_returns
        WHERE purchase_id = $1 AND status = 'COMPLETED'`,
      [params.purchaseId],
    );
    const returnedAfter = Number(sums.returned);
    const returnedBefore = returnedAfter - params.returnSubtotal;
    const remainingBefore = active.documentSubtotal - returnedBefore;
    const remainingAfter = Math.max(active.documentSubtotal - returnedAfter, 0);

    const newBase =
      remainingBefore <= 0
        ? 0
        : roundHalfUp2(active.baseAmount * (remainingAfter / remainingBefore));

    await this.markVoided(manager, active, {
      reason: `Devolución ${params.returnNumber}`,
      userId: params.userId,
      voidedOn: params.date,
    });

    const isBelowMinimumBase =
      active.minimumBase !== null && newBase < active.minimumBase;
    if (newBase <= 0 || isBelowMinimumBase) {
      return { voided: active, issued: null };
    }

    const issued = await this.insertWithholding(manager, {
      storeId: params.storeId,
      branchId: active.branchId,
      sourceType: IrWithholdingSourceType.PURCHASE,
      documentId: params.purchaseId,
      supplierId: active.supplierId,
      partyName: active.partyName,
      partyTaxId: active.partyTaxId,
      code: active.code,
      concept: active.concept,
      rate: active.rate,
      minimumBase: active.minimumBase,
      catalogVersion: active.catalogVersion,
      documentSubtotal: active.documentSubtotal,
      baseAmount: newBase,
      amount: calculateWithholdingAmount(newBase, active.rate),
      adjustmentReason: `Reemisión por devolución ${params.returnNumber}`,
      withheldOn: params.date,
      replacesId: active.id,
      userId: params.userId,
    });
    return { voided: active, issued };
  }

  /** Anula una retención a mano (dueño). */
  async voidByUuid(
    scope: TenantScope,
    userId: number,
    uuid: string,
    reason: string,
  ): Promise<SuccessResponse> {
    if (reason.trim().length < MIN_REASON_LENGTH) {
      throw new BadRequestException('Escribí por qué se anula la retención.');
    }
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      // Siempre se bloquea primero el documento: pay, cancelInvoice, createReturn y
      // esta anulación quedan serializados por esa fila y no se cruzan los locks
      // de la cuenta del proveedor y de la retención.
      // Se lee la retención sin bloquear solo para saber cuál es su documento.
      const found = await lockWithholdingByUuid(manager, storeId, uuid, {
        lock: false,
      });
      if (!found) {
        throw new NotFoundException(`Retención ${uuid} no encontrada`);
      }
      const isPurchase = found.sourceType === IrWithholdingSourceType.PURCHASE;
      const document = await loadWithholdingDocument(
        manager,
        found.sourceType,
        storeId,
        { id: (isPurchase ? found.purchaseId : found.expenseId)! },
        { lock: true },
      );
      // Ya con el documento bloqueado, se relee y bloquea la retención.
      const withholding = await lockWithholdingByUuid(manager, storeId, uuid);
      if (!withholding) {
        throw new NotFoundException(`Retención ${uuid} no encontrada`);
      }
      if (withholding.status === 'VOIDED') {
        throw new BadRequestException('Esa retención ya estaba anulada.');
      }
      if (document.status === 'CANCELLED') {
        throw new BadRequestException(
          `${document.number} está anulada: la retención ya se anuló con el documento.`,
        );
      }

      const voidedOn = await findTodayInStore(
        manager,
        storeId,
        document.branchId,
      );
      await this.markVoided(manager, withholding, {
        reason: reason.trim(),
        userId,
        voidedOn,
      });

      if (isPurchase) {
        const locked = await this.account.lockAccount(
          manager,
          storeId,
          document.supplierId!,
        );
        await this.account.unwithhold(manager, {
          account: locked,
          amount: withholding.amount,
          purchaseId: document.id,
          irWithholdingId: withholding.id,
          userId,
          reference: withholding.number,
        });
        await refreshPurchaseCredit(manager, document.id);
      } else {
        await refreshExpensePaymentTotals(manager, document.id);
      }

      return {
        status: 'ok',
        uuid: withholding.uuid,
        message: `Retención ${withholding.number} anulada: ${document.number} vuelve a deber ${formatWithholdingMoney(withholding.amount)}.`,
      };
    });
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  private async apply(
    manager: EntityManager,
    sourceType: IrWithholdingSourceType,
    params: ApplyParams,
  ): Promise<AppliedWithholding> {
    const profile = await this.fiscalProfile.findByStoreId(params.storeId);
    const availability = resolveStoreWithholdingAvailability(profile);
    if (!availability.isEnabled) {
      throw new BadRequestException(
        `Tu tienda no está habilitada para retener: ${DISABLED_REASON_TEXT[availability.disabledReason!]}.`,
      );
    }

    const document = await loadWithholdingDocument(
      manager,
      sourceType,
      params.storeId,
      { id: params.documentId },
    );
    if (document.status === 'CANCELLED' || document.status === 'DRAFT') {
      throw new BadRequestException(
        `${document.number} no admite retención: está ${document.status === 'DRAFT' ? 'en borrador' : 'anulada'}.`,
      );
    }

    const existing = await findActiveWithholding(
      manager,
      sourceType,
      document.id,
    );
    if (existing) {
      throw new ConflictException(
        `${document.number} ya tiene la retención ${existing.number}.`,
      );
    }

    const proposal = proposeIrWithholding({
      supplierRegime: document.supplierRegime,
      isSupplierExempt: document.isSupplierExempt,
      supplierDefaultCode: document.supplierDefaultCode,
      partyTaxId: document.partyTaxId,
      documentSubtotal: document.subtotal,
      code: params.input.code,
      baseAmount: params.input.baseAmount,
    });
    const { amount, reason } = this.resolveAmountOrFail(
      proposal,
      document,
      params.input,
    );

    const pending = roundHalfUp2(
      document.total - document.paidTotal - document.withheldAmount,
    );
    if (amount > pending) {
      throw new BadRequestException(
        `La retención de ${formatWithholdingMoney(amount)} supera lo pendiente (${formatWithholdingMoney(pending)}).`,
      );
    }

    return this.insertWithholding(manager, {
      storeId: params.storeId,
      branchId: document.branchId,
      sourceType,
      documentId: document.id,
      supplierId: document.supplierId,
      partyName: document.partyName ?? 'Sin nombre',
      partyTaxId: document.partyTaxId!,
      code: proposal.entry.code,
      concept: proposal.entry.concept,
      rate: proposal.entry.rate,
      minimumBase: proposal.entry.minimumBase,
      catalogVersion: IR_WITHHOLDING_CATALOG_VERSION,
      documentSubtotal: proposal.documentSubtotal,
      baseAmount: proposal.baseAmount,
      amount,
      adjustmentReason: reason,
      withheldOn: params.withheldOn,
      replacesId: null,
      userId: params.userId,
    });
  }

  /**
   * Traduce la sugerencia a un monto o a un 400 con el mensaje del contrato.
   * Un proveedor exento o de cuota fija admite forzar con motivo; el mínimo y
   * el RUC faltante no se fuerzan.
   */
  private resolveAmountOrFail(
    proposal: WithholdingProposal,
    document: WithholdingDocument,
    input: IrWithholdingInput,
  ): { amount: number; reason: string | null } {
    const reason = input.reason?.trim() ?? '';
    const hasValidReason = reason.length >= MIN_REASON_LENGTH;
    const partyLabel = document.partyName ?? 'El proveedor';

    if (proposal.suggestion === IrWithholdingSuggestion.MISSING_PARTY_ID) {
      throw new BadRequestException(
        `${partyLabel} no tiene RUC ni cédula: la constancia de retención lo exige.`,
      );
    }
    if (isBelowMinimum(proposal.entry, proposal.baseAmount)) {
      throw new BadRequestException(
        `La base ${formatWithholdingMoney(proposal.baseAmount)} está por debajo del mínimo de C$${proposal.entry.minimumBase!.toLocaleString('en-US')} del código ${proposal.entry.code}: no se retiene.`,
      );
    }

    const isForced =
      proposal.suggestion === IrWithholdingSuggestion.SUPPLIER_EXEMPT ||
      proposal.suggestion === IrWithholdingSuggestion.SUPPLIER_CUOTA_FIJA;
    if (isForced && !hasValidReason) {
      const why =
        proposal.suggestion === IrWithholdingSuggestion.SUPPLIER_EXEMPT
          ? 'exento'
          : 'cuota fija';
      throw new BadRequestException(
        `Este proveedor no lleva retención (${why}). Para retener igual, escribí el motivo.`,
      );
    }

    const baseChanged = proposal.baseAmount !== proposal.documentSubtotal;
    if (baseChanged && !hasValidReason) {
      throw new BadRequestException(
        'Escribí por qué la base difiere del subtotal.',
      );
    }

    return {
      amount: calculateWithholdingAmount(
        proposal.baseAmount,
        proposal.entry.rate,
      ),
      reason: reason.length > 0 ? reason : null,
    };
  }

  private async insertWithholding(
    manager: EntityManager,
    row: {
      storeId: number;
      branchId: number | null;
      sourceType: IrWithholdingSourceType;
      documentId: number;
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
      adjustmentReason: string | null;
      withheldOn: string;
      replacesId: number | null;
      userId: number;
    },
  ): Promise<AppliedWithholding> {
    const mainBranchId = await findMainBranchId(manager, row.storeId);
    if (mainBranchId === null) {
      throw new BadRequestException(
        'La tienda no tiene ninguna sucursal, y la constancia se numera por sucursal.',
      );
    }
    const number = await this.sequences.next(
      manager,
      row.storeId,
      mainBranchId,
      DocumentType.IR_WITHHOLDING,
      'RET-',
    );
    const isPurchase = row.sourceType === IrWithholdingSourceType.PURCHASE;
    const uuid = uuidv4();

    let inserted: Array<{ id: string }>;
    try {
      inserted = await manager.query<Array<{ id: string }>>(
        `INSERT INTO ir_withholdings
           (uuid, store_id, store_branch_id, withholding_number, status,
            source_type, purchase_id, expense_id, supplier_id, party_name,
            party_tax_id, code, concept, rate, minimum_base, catalog_version,
            document_subtotal, base_amount, amount, adjustment_reason,
            withheld_on, replaces_withholding_id, created_by)
         VALUES ($1::uuid, $2, $3, $4, 'ACTIVE',
                 $5::ir_withholding_source, $6, $7, $8, $9, $10, $11, $12,
                 $13::numeric, $14::numeric, $15, $16::numeric, $17::numeric,
                 $18::numeric, $19, $20::date, $21, $22)
         RETURNING id`,
        [
          uuid,
          row.storeId,
          row.branchId,
          number,
          row.sourceType,
          isPurchase ? row.documentId : null,
          isPurchase ? null : row.documentId,
          row.supplierId,
          row.partyName,
          row.partyTaxId,
          row.code,
          row.concept,
          row.rate,
          row.minimumBase,
          row.catalogVersion,
          row.documentSubtotal,
          row.baseAmount,
          row.amount,
          row.adjustmentReason,
          row.withheldOn,
          row.replacesId,
          row.userId,
        ],
      );
    } catch (error: unknown) {
      // El índice único parcial es la garantía real: dos peticiones a la vez
      // pasan el chequeo previo y solo una gana.
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
        throw new ConflictException('El documento ya tiene una retención.');
      }
      throw error;
    }

    await manager.query(
      `UPDATE ${isPurchase ? 'purchases' : 'expenses'}
          SET withheld_amount = $2::numeric
        WHERE id = $1`,
      [row.documentId, row.amount],
    );

    return { id: Number(inserted[0].id), uuid, number, amount: row.amount };
  }

  private async markVoided(
    manager: EntityManager,
    withholding: WithholdingRecord,
    params: { reason: string; userId: number; voidedOn: string },
  ): Promise<void> {
    await manager.query(
      `UPDATE ir_withholdings
          SET status = 'VOIDED', voided_on = $2::date, void_reason = $3,
              voided_by = $4, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1`,
      [withholding.id, params.voidedOn, params.reason, params.userId],
    );
    const isPurchase =
      withholding.sourceType === IrWithholdingSourceType.PURCHASE;
    await manager.query(
      `UPDATE ${isPurchase ? 'purchases' : 'expenses'}
          SET withheld_amount = 0
        WHERE id = $1`,
      [isPurchase ? withholding.purchaseId : withholding.expenseId],
    );
  }

  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar en qué tienda se anula la retención.',
      );
    }
    return scope.requestedStoreId;
  }
}

/** Lo que toda aplicación de retención necesita saber. */
export interface ApplyParams {
  documentId: number;
  storeId: number;
  input: IrWithholdingInput;
  userId: number;
  /** Fecha de la retención (`YYYY-MM-DD`). */
  withheldOn: string;
}
