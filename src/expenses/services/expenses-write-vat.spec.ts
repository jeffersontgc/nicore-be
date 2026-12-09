import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { IrWithholdingsService } from '../../ir-withholdings/services/ir-withholdings.service';
import { loadCatalogTaxes } from '../../stores/fiscal/purchase-vat.queries';
import type { CatalogTax } from '../../stores/fiscal/purchase-vat.rules';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import {
  FiscalRegime,
  TaxClassification,
  VatCreditStatus,
} from '../../utils/enums';
import { RUC_FORMAT_MESSAGE } from '../../utils/ruc';
import {
  ADJUSTMENT_NEEDS_LINES_MESSAGE,
  VENDOR_NAME_REQUIRED_MESSAGE,
} from './expense-vat.helpers';
import { ExpensesWriteService } from './expenses-write.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../stores/fiscal/purchase-vat.queries', () => ({
  loadCatalogTaxes: jest.fn(),
}));

const SCOPE = new TenantScope(1, 1, [5], 5);
const UUID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const VALID_RUC = 'J0310000000001';

const IVA: CatalogTax = {
  taxId: 1,
  uuid: UUID(1),
  name: 'IVA 15%',
  rate: 0.15,
  classification: TaxClassification.GRAVADO,
};

type Call = { sql: string; params: unknown[] };

describe('ExpensesWriteService · IVA por catálogo', () => {
  let service: ExpensesWriteService;
  let calls: Call[];
  let supplierInfo: Record<string, unknown> | null;
  let currentRow: Record<string, unknown>;
  let beforeRow: Record<string, unknown>;

  const sqlCalls = (fragment: string): Call[] =>
    calls.filter((call) => call.sql.includes(fragment));

  beforeEach(async () => {
    calls = [];
    supplierInfo = null;
    beforeRow = {
      id: '50',
      supplier_id: null,
      vendor_tax_id: null,
      vendor_name: null,
    };
    currentRow = {
      supplier_id: null,
      expense_date: '2026-12-08',
      vendor_document_date: null,
      vendor_reference: 'REC-1',
      tax_total: '15',
    };

    const query = jest.fn((sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      if (sql.includes('FROM expense_categories WHERE uuid'))
        return Promise.resolve([{ id: '1' }]);
      if (sql.includes('AS code FROM stores'))
        return Promise.resolve([{ code: 'NIO' }]);
      if (sql.includes('FROM stores s'))
        return Promise.resolve([
          { tax_enabled: true, fiscal_regime: FiscalRegime.GENERAL },
        ]);
      if (sql.includes('FROM suppliers WHERE id'))
        return Promise.resolve(supplierInfo ? [supplierInfo] : []);
      if (sql.includes('SELECT id FROM suppliers'))
        return Promise.resolve([{ id: '3' }]);
      if (sql.includes('SELECT id FROM store_branches'))
        return Promise.resolve([{ id: '7' }]);
      if (sql.includes('INSERT INTO expenses'))
        return Promise.resolve([{ id: '50', uuid: 'exp-uuid' }]);
      if (sql.includes('INSERT INTO expense_items'))
        return Promise.resolve([{ id: '60' }]);
      if (sql.includes('FROM expenses\n        WHERE uuid'))
        return Promise.resolve([
          {
            id: '50',
            uuid: 'exp-uuid',
            store_branch_id: null,
            expense_number: 'GAS-1',
            status: 'DRAFT',
            total: '0',
            paid_total: '0',
            outstanding_amount: '0',
          },
        ]);
      if (sql.includes('SELECT id, supplier_id, vendor_tax_id'))
        return Promise.resolve([beforeRow]);
      if (sql.includes('vendor_document_date::text'))
        return Promise.resolve([currentRow]);
      if (sql.includes('SELECT outstanding_amount'))
        return Promise.resolve([{ outstanding: '0' }]);
      return Promise.resolve([]);
    });
    const manager = { query };

    const module = await Test.createTestingModule({
      providers: [
        ExpensesWriteService,
        {
          provide: getDataSourceToken(),
          useValue: {
            transaction: (cb: (m: unknown) => unknown) => cb(manager),
          },
        },
        {
          provide: DocumentSequencesService,
          useValue: { next: jest.fn().mockResolvedValue('GAS-000001') },
        },
        { provide: CashSessionsService, useValue: {} },
        { provide: IrWithholdingsService, useValue: {} },
      ],
    }).compile();
    service = module.get(ExpensesWriteService);

    (loadCatalogTaxes as jest.Mock).mockImplementation(
      (_m, _s, uuids: string[]) =>
        Promise.resolve(
          new Map(
            [IVA].filter((t) => uuids.includes(t.uuid)).map((t) => [t.uuid, t]),
          ),
        ),
    );
  });

  const create = (
    overrides: Record<string, unknown> = {},
    lineOverrides: Record<string, unknown> = {},
  ) =>
    service.create(SCOPE, 9, {
      storeUuid: 's',
      expenseDate: '2026-12-08',
      vendorReference: 'REC-1',
      lines: [
        {
          categoryUuid: UUID(5),
          unitAmount: 100,
          quantity: 1,
          ...lineOverrides,
        },
      ],
      ...overrides,
    });

  const insertParams = () => sqlCalls('INSERT INTO expenses')[0].params;

  describe('create', () => {
    it('con taxUuids escribe expense_item_taxes con snapshot y totales con IVA', async () => {
      supplierInfo = {
        name: 'Eléctrica S.A.',
        tax_id: VALID_RUC,
        fiscal_regime: null,
      };
      await create({ supplierUuid: UUID(3) }, { taxUuids: [UUID(1)] });

      const params = insertParams();
      expect(params[12]).toBe(15); // tax_total
      expect(params[13]).toBe(115); // total
      expect(params[17]).toBe(VALID_RUC);
      expect(params[18]).toBe('Eléctrica S.A.');
      expect(params[20]).toBe(VatCreditStatus.CREDITABLE);

      const taxInsert = sqlCalls('INSERT INTO expense_item_taxes')[0];
      expect(taxInsert.params).toEqual([
        60,
        1,
        'IVA 15%',
        0.15,
        TaxClassification.GRAVADO,
        15,
      ]);
    });

    it('sin taxUuids no lleva IVA: NO_VAT y ninguna fila de impuesto', async () => {
      await create();
      expect(insertParams()[12]).toBe(0);
      expect(insertParams()[20]).toBe(VatCreditStatus.NO_VAT);
      expect(sqlCalls('INSERT INTO expense_item_taxes')).toHaveLength(0);
    });

    it('IVA con RUC tecleado válido y su nombre queda CREDITABLE (luz sin proveedor)', async () => {
      await create(
        { vendorTaxId: 'j031-000000000-1', vendorName: 'Disnorte' },
        { taxUuids: [UUID(1)] },
      );
      expect(insertParams()[17]).toBe(VALID_RUC);
      expect(insertParams()[18]).toBe('Disnorte');
      expect(insertParams()[20]).toBe(VatCreditStatus.CREDITABLE);
    });

    it('RUC tecleado inválido → 400 con el mensaje del formato', async () => {
      await expect(
        create({ vendorTaxId: '123', vendorName: 'X' }),
      ).rejects.toThrow(new BadRequestException(RUC_FORMAT_MESSAGE));
    });

    it('RUC tecleado sin nombre ni proveedor → 400', async () => {
      await expect(create({ vendorTaxId: VALID_RUC })).rejects.toThrow(
        new BadRequestException(VENDOR_NAME_REQUIRED_MESSAGE),
      );
    });

    it('ajuste de redondeo se suma a la fila gravada y cuadra el total', async () => {
      await create({ taxAdjustment: 0.02 }, { taxUuids: [UUID(1)] });
      expect(insertParams()[12]).toBe(15.02);
      expect(insertParams()[19]).toBe(0.02);
      expect(sqlCalls('INSERT INTO expense_item_taxes')[0].params[5]).toBe(
        15.02,
      );
    });

    it('fecha del documento posterior a la del gasto → 400', async () => {
      await expect(
        create({ vendorDocumentDate: '2026-12-09' }),
      ).rejects.toThrow(/no puede ser posterior/);
    });

    it('impuesto inexistente o retirado → 404 y no inserta el gasto', async () => {
      await expect(create({}, { taxUuids: [UUID(9)] })).rejects.toThrow();
      expect(sqlCalls('INSERT INTO expenses')).toHaveLength(0);
    });
  });

  describe('update', () => {
    const update = (overrides: Record<string, unknown>) =>
      service.update(SCOPE, {
        storeUuid: 's',
        uuid: UUID(7),
        ...overrides,
      });

    it('taxAdjustment sin lines → 400', async () => {
      await expect(update({ taxAdjustment: 0.5 })).rejects.toThrow(
        new BadRequestException(ADJUSTMENT_NEEDS_LINES_MESSAGE),
      );
    });

    it('con lines reemplaza líneas e impuestos y recalcula el estado', async () => {
      await update({
        lines: [
          { categoryUuid: UUID(5), unitAmount: 100, taxUuids: [UUID(1)] },
        ],
        vendorTaxId: VALID_RUC,
        vendorName: 'Disnorte',
      });
      expect(sqlCalls('DELETE FROM expense_items')).toHaveLength(1);
      expect(sqlCalls('INSERT INTO expense_item_taxes')).toHaveLength(1);
      const fiscal = sqlCalls('SET vendor_document_date')[0];
      expect(fiscal.params.slice(2)).toEqual([
        VALID_RUC,
        'Disnorte',
        VatCreditStatus.CREDITABLE,
      ]);
    });

    it('vendorTaxId "" borra el snapshot y vuelve a copiarlo de la ficha', async () => {
      beforeRow = {
        id: '50',
        supplier_id: '3',
        vendor_tax_id: 'J0310000000009',
        vendor_name: 'Tecleado',
      };
      currentRow = { ...currentRow, supplier_id: '3' };
      supplierInfo = {
        name: 'Ficha S.A.',
        tax_id: VALID_RUC,
        fiscal_regime: null,
      };

      await update({ vendorTaxId: '', vendorName: '' });

      const fiscal = sqlCalls('SET vendor_document_date')[0];
      expect(fiscal.params.slice(2, 4)).toEqual([VALID_RUC, 'Ficha S.A.']);
    });

    it('sin tocar RUC ni nombre se conserva el snapshot guardado', async () => {
      beforeRow = {
        id: '50',
        supplier_id: null,
        vendor_tax_id: VALID_RUC,
        vendor_name: 'Guardado',
      };
      await update({ description: 'x' });
      const fiscal = sqlCalls('SET vendor_document_date')[0];
      expect(fiscal.params.slice(2, 4)).toEqual([VALID_RUC, 'Guardado']);
    });
  });
});
