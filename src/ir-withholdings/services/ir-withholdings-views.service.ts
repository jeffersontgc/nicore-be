import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { monthRange } from '../../fiscal-reports/fiscal-period';
import { money } from '../../fiscal-reports/money';
import {
  DEFAULT_IR_WITHHOLDING_CODE,
  IR_WITHHOLDING_CATALOG,
  IR_WITHHOLDING_CATALOG_VERSION,
} from '../../stores/fiscal/ir-withholding.catalog';
import {
  DISABLED_REASON_TEXT,
  proposeIrWithholding,
  resolveStoreWithholdingAvailability,
} from '../../stores/fiscal/ir-withholding.rules';
import { StoreFiscalProfileService } from '../../stores/services/store-fiscal-profile.service';
import {
  FiscalRegime,
  IrWithholdingMovement,
  IrWithholdingSourceType,
  IrWithholdingStatus,
} from '../../utils/enums';
import { IrWithholdingProposalArgs } from '../dto/ir-withholding.args';
import {
  IrWithholdingCertificate,
  IrWithholdingCodeTotal,
  IrWithholdingProposal,
  IrWithholdingReportRow,
  IrWithholdingSettings,
  IrWithholdingsMadeReport,
} from '../models/ir-withholding';
import { loadWithholdingDocument } from './ir-withholding.queries';

type Row = Record<string, string | boolean | null>;

/** Día del mes siguiente en que se paga lo retenido. */
const DUE_DAY = '05';

/**
 * Lecturas de las retenciones IR que hace la tienda: configuración, propuesta
 * para la UI, constancia imprimible y reporte mensual.
 */
@Injectable()
export class IrWithholdingsViewsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly fiscalProfile: StoreFiscalProfileService,
  ) {}

  async settings(scope: TenantScope): Promise<IrWithholdingSettings> {
    const profile = await this.fiscalProfile.findByStoreId(
      this.singleStoreId(scope),
    );
    const availability = resolveStoreWithholdingAvailability(profile);

    return {
      isEnabled: availability.isEnabled,
      disabledReason: availability.disabledReason,
      canRegisterReceived: profile.fiscalRegime === FiscalRegime.GENERAL,
      catalogVersion: IR_WITHHOLDING_CATALOG_VERSION,
      defaultCode: DEFAULT_IR_WITHHOLDING_CODE,
      codes: IR_WITHHOLDING_CATALOG.map((entry) => ({ ...entry })),
    };
  }

  /** Precalcula para la UI; la mutación vuelve a calcular y es la que manda. */
  async proposal(
    scope: TenantScope,
    args: IrWithholdingProposalArgs,
  ): Promise<IrWithholdingProposal> {
    const storeId = this.singleStoreId(scope);
    const profile = await this.fiscalProfile.findByStoreId(storeId);
    const availability = resolveStoreWithholdingAvailability(profile);
    if (!availability.isEnabled) {
      throw new BadRequestException(
        `Tu tienda no está habilitada para retener: ${DISABLED_REASON_TEXT[availability.disabledReason!]}.`,
      );
    }
    if (!args.documentUuid && args.documentSubtotal == null) {
      throw new BadRequestException(
        'Hace falta el subtotal del documento para calcular la retención.',
      );
    }

    const party = args.documentUuid
      ? await this.existingDocumentParty(storeId, args)
      : await this.newDocumentParty(storeId, args);

    const result = proposeIrWithholding({
      supplierRegime: party.supplierRegime,
      isSupplierExempt: party.isSupplierExempt,
      supplierDefaultCode: party.supplierDefaultCode,
      partyTaxId: party.partyTaxId,
      documentSubtotal: party.documentSubtotal,
      code: args.code,
      baseAmount: args.baseAmount,
    });

    return {
      suggestion: result.suggestion,
      code: result.entry.code,
      concept: result.entry.concept,
      rate: result.entry.rate,
      minimumBase: result.entry.minimumBase,
      documentSubtotal: result.documentSubtotal,
      baseAmount: result.baseAmount,
      amount: result.amount,
      isBelowMinimum: result.isBelowMinimum,
      partyName: party.partyName,
      partyTaxId: party.partyTaxId,
    };
  }

  /** Constancia con los 6 campos mínimos del art. 57. */
  async certificate(
    scope: TenantScope,
    uuid: string,
  ): Promise<IrWithholdingCertificate> {
    const storeId = this.singleStoreId(scope);
    const [row] = await this.dataSource.query<Row[]>(
      `SELECT w.uuid::text AS uuid, w.withholding_number AS number,
              w.status::text AS status, w.withheld_on::text AS withheld_on,
              w.party_name, w.party_tax_id, w.code, w.concept, w.base_amount,
              w.amount, w.rate, w.source_type::text AS source_type,
              w.voided_on::text AS voided_on, w.void_reason,
              coalesce(p.purchase_number, x.expense_number) AS document_number,
              coalesce(p.supplier_invoice_number, x.vendor_reference)
                AS supplier_document_number,
              rep.withholding_number AS replaces_number,
              st.name AS trade_name, st.legal_name, st.tax_id,
              coalesce(b.address, st.address) AS address
         FROM ir_withholdings w
         JOIN stores st ON st.id = w.store_id
         LEFT JOIN LATERAL (
           SELECT address FROM store_branches
            WHERE store_id = w.store_id AND deleted_at IS NULL
            ORDER BY is_main DESC, id
            LIMIT 1
         ) b ON TRUE
         LEFT JOIN purchases p ON p.id = w.purchase_id
         LEFT JOIN expenses x ON x.id = w.expense_id
         LEFT JOIN ir_withholdings rep ON rep.id = w.replaces_withholding_id
        WHERE w.uuid = $1::uuid AND w.store_id = $2`,
      [uuid, storeId],
    );
    if (!row) {
      throw new NotFoundException(`Retención ${uuid} no encontrada`);
    }

    return {
      uuid: row.uuid as string,
      number: row.number as string,
      status: row.status as IrWithholdingStatus,
      withheldOn: row.withheld_on as string,
      issuer: {
        legalName: row.legal_name as string | null,
        tradeName: row.trade_name as string,
        taxId: (row.tax_id as string | null) ?? '',
        address: row.address as string | null,
      },
      partyName: row.party_name as string,
      partyTaxId: row.party_tax_id as string,
      code: row.code as string,
      concept: row.concept as string,
      baseAmount: money(row.base_amount),
      amount: money(row.amount),
      rate: Number(row.rate),
      sourceType: row.source_type as IrWithholdingSourceType,
      documentNumber: row.document_number as string,
      supplierDocumentNumber: row.supplier_document_number as string | null,
      voidedOn: row.voided_on as string | null,
      voidReason: row.void_reason as string | null,
      replacesNumber: row.replaces_number as string | null,
    };
  }

  /**
   * Retenciones efectuadas en un mes, con lo anulado como fila negativa. Una
   * retención cuenta en el mes en que se hizo y su anulación resta en el mes en
   * que se anuló: un mes ya declarado no se reabre. Lo que alimenta la DMI.
   */
  async madeReport(
    scope: TenantScope,
    year: number,
    month: number,
  ): Promise<IrWithholdingsMadeReport> {
    const storeId = this.singleStoreId(scope);
    const range = monthRange(year, month);
    const profile = await this.fiscalProfile.findByStoreId(storeId);

    const columns = `w.uuid::text AS uuid, w.withholding_number AS number,
              w.party_name, w.party_tax_id, w.code, w.concept, w.rate,
              w.source_type::text AS source_type,
              coalesce(p.purchase_number, x.expense_number) AS document_number`;
    const joins = `FROM ir_withholdings w
         LEFT JOIN purchases p ON p.id = w.purchase_id
         LEFT JOIN expenses x ON x.id = w.expense_id`;

    const rows = await this.dataSource.query<Row[]>(
      `SELECT ${columns}, 'WITHHELD' AS movement, w.withheld_on::text AS movement_date,
              w.base_amount AS base_amount, w.amount AS amount
         ${joins}
        WHERE w.store_id = $1 AND w.withheld_on BETWEEN $2::date AND $3::date
       UNION ALL
       SELECT ${columns}, 'VOIDED' AS movement, w.voided_on::text AS movement_date,
              -w.base_amount AS base_amount, -w.amount AS amount
         ${joins}
        WHERE w.store_id = $1 AND w.status = 'VOIDED'
          AND w.voided_on BETWEEN $2::date AND $3::date
        ORDER BY movement_date, number, movement`,
      [storeId, range.from, range.lastDay],
    );

    const reportRows = rows.map((row): IrWithholdingReportRow => ({
      uuid: row.uuid as string,
      number: row.number as string,
      movement: row.movement as IrWithholdingMovement,
      date: row.movement_date as string,
      partyName: row.party_name as string,
      partyTaxId: row.party_tax_id as string,
      code: row.code as string,
      rate: Number(row.rate),
      baseAmount: money(row.base_amount),
      amount: money(row.amount),
      sourceType: row.source_type as IrWithholdingSourceType,
      documentNumber: row.document_number as string,
    }));

    const byCode = this.totalByCode(rows, reportRows);
    return {
      year,
      month,
      periodStart: range.from,
      periodEnd: range.lastDay,
      dueDate: `${range.to.slice(0, 8)}${DUE_DAY}`,
      isEnabled: resolveStoreWithholdingAvailability(profile).isEnabled,
      rows: reportRows,
      byCode,
      totalBase: money(byCode.reduce((sum, item) => sum + item.baseAmount, 0)),
      totalAmount: money(byCode.reduce((sum, item) => sum + item.amount, 0)),
    };
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  private totalByCode(
    rawRows: Row[],
    rows: IrWithholdingReportRow[],
  ): IrWithholdingCodeTotal[] {
    const totals = new Map<string, IrWithholdingCodeTotal>();
    rows.forEach((row, index) => {
      const total = totals.get(row.code) ?? {
        code: row.code,
        concept: rawRows[index].concept as string,
        rate: row.rate,
        count: 0,
        baseAmount: 0,
        amount: 0,
      };
      total.baseAmount = money(total.baseAmount + row.baseAmount);
      total.amount = money(total.amount + row.amount);
      if (row.movement === IrWithholdingMovement.WITHHELD) total.count += 1;
      totals.set(row.code, total);
    });
    return [...totals.values()].sort((a, b) => a.code.localeCompare(b.code));
  }

  private async existingDocumentParty(
    storeId: number,
    args: IrWithholdingProposalArgs,
  ): Promise<PartyInfo> {
    const document = await loadWithholdingDocument(
      this.dataSource,
      args.sourceType,
      storeId,
      { uuid: args.documentUuid! },
    );
    return {
      supplierRegime: document.supplierRegime,
      isSupplierExempt: document.isSupplierExempt,
      supplierDefaultCode: document.supplierDefaultCode,
      partyName: document.partyName,
      partyTaxId: document.partyTaxId,
      documentSubtotal: document.subtotal,
    };
  }

  private async newDocumentParty(
    storeId: number,
    args: IrWithholdingProposalArgs,
  ): Promise<PartyInfo> {
    const typedTaxId = args.vendorTaxId?.trim() || null;
    const typedName = args.vendorName?.trim() || null;

    if (!args.supplierUuid) {
      return {
        supplierRegime: null,
        isSupplierExempt: false,
        supplierDefaultCode: null,
        partyName: typedName,
        partyTaxId: typedTaxId,
        documentSubtotal: args.documentSubtotal!,
      };
    }

    const [supplier] = await this.dataSource.query<Row[]>(
      `SELECT sup.fiscal_regime::text AS regime,
              sup.is_ir_withholding_exempt AS is_exempt,
              sup.ir_withholding_code AS default_code,
              coalesce(NULLIF(btrim(sup.business_name), ''),
                       NULLIF(btrim(concat_ws(' ', sup.firstname, sup.lastname)), ''))
                AS name,
              coalesce(NULLIF(btrim(sup.tax_id), ''),
                       NULLIF(btrim(sup.identity_document), '')) AS tax_id
         FROM suppliers sup
        WHERE sup.uuid = $1::uuid AND sup.store_id = $2
          AND sup.deleted_at IS NULL`,
      [args.supplierUuid, storeId],
    );
    if (!supplier) {
      throw new NotFoundException(
        `Proveedor ${args.supplierUuid} no encontrado`,
      );
    }

    return {
      supplierRegime: supplier.regime as FiscalRegime | null,
      isSupplierExempt: supplier.is_exempt === true,
      supplierDefaultCode: supplier.default_code as string | null,
      partyName: (supplier.name as string | null) ?? typedName,
      partyTaxId: (supplier.tax_id as string | null) ?? typedTaxId,
      documentSubtotal: args.documentSubtotal!,
    };
  }

  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar de qué tienda son las retenciones.',
      );
    }
    return scope.requestedStoreId;
  }
}

interface PartyInfo {
  supplierRegime: FiscalRegime | null;
  isSupplierExempt: boolean;
  supplierDefaultCode: string | null;
  partyName: string | null;
  partyTaxId: string | null;
  documentSubtotal: number;
}
