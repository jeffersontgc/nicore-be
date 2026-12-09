import { Test } from '@nestjs/testing';
import { Workbook } from 'exceljs';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { VatCreditSourceType } from '../../utils/enums';
import { VatCreditAnnexRow } from '../models/vat-credit-annex';
import { VatCreditAnnexFileService } from './vat-credit-annex-file.service';
import { VatCreditAnnexService } from './vat-credit-annex.service';

const SCOPE = new TenantScope(1, 1, [5], 5);

const row = (
  overrides: Partial<VatCreditAnnexRow> = {},
): VatCreditAnnexRow => ({
  sourceType: VatCreditSourceType.PURCHASE,
  sourceUuid: 'u1',
  sourceNumber: 'FC-000001',
  supplierTaxId: 'J031-0000000001',
  supplierName: 'Distribuidora S.A., Ltda.',
  documentNumber: '000123',
  description: ' Compra de mercadería ',
  issueDate: '2026-11-30',
  taxableBase: 100,
  vatAmount: 15,
  rowCode: null,
  isRucValid: true,
  hasDocumentNumber: true,
  ...overrides,
});

const HEADERS = [
  'Numero RUC',
  'Nombre y Apellido o Razon Social',
  'Numero Documento',
  'Descripcion del Pago',
  'Fecha de Emision de Documento',
  'Ingreso sin IVA',
  'Monto IVA Trasladado',
  'Codigo Renglon',
];

describe('VatCreditAnnexFileService', () => {
  let service: VatCreditAnnexFileService;
  let rows: VatCreditAnnexRow[];

  beforeEach(async () => {
    rows = [];
    const module = await Test.createTestingModule({
      providers: [
        VatCreditAnnexFileService,
        {
          provide: VatCreditAnnexService,
          useValue: { find: jest.fn(() => Promise.resolve({ rows })) },
        },
      ],
    }).compile();
    service = module.get(VatCreditAnnexFileService);
  });

  const readSheet = async (contentBase64: string) => {
    const workbook = new Workbook();
    await workbook.xlsx.load(Buffer.from(contentBase64, 'base64') as never);
    return workbook;
  };

  it('genera una hoja con los 8 encabezados literales en la fila 1', async () => {
    rows = [row()];
    const file = await service.generate(SCOPE, 2026, 11);
    const workbook = await readSheet(file.contentBase64);
    expect(workbook.worksheets.map((s) => s.name)).toEqual([
      'CREDITO FISCAL IVA',
    ]);
    const sheet = workbook.worksheets[0];
    expect(
      HEADERS.map((_, index) => sheet.getRow(1).getCell(index + 1).value),
    ).toEqual(HEADERS);
  });

  it('escribe RUC normalizado, nombre saneado, ceros del documento, fecha y montos', async () => {
    rows = [row()];
    const file = await service.generate(SCOPE, 2026, 11);
    const sheet = (await readSheet(file.contentBase64)).worksheets[0];
    const data = sheet.getRow(2);
    expect(data.getCell(1).value).toBe('J0310000000001');
    expect(data.getCell(2).value).toBe('Distribuidora SA Ltda');
    expect(data.getCell(3).value).toBe('000123');
    expect(data.getCell(4).value).toBe('Compra de mercadería');
    const issued = data.getCell(5).value as Date;
    expect(issued).toBeInstanceOf(Date);
    expect(issued.toISOString().slice(0, 10)).toBe('2026-11-30');
    expect(data.getCell(6).value).toBe(100);
    expect(data.getCell(7).value).toBe(15);
    expect(data.getCell(8).value ?? '').toBe('');
    expect(sheet.rowCount).toBe(2);
  });

  it('marca con relleno las filas dudosas y cuenta los totales', async () => {
    rows = [
      row(),
      row({ sourceUuid: 'u2', isRucValid: false, supplierTaxId: null }),
      row({ sourceUuid: 'u3', hasDocumentNumber: false, documentNumber: null }),
    ];
    const file = await service.generate(SCOPE, 2026, 11);
    expect(file.rowCount).toBe(3);
    expect(file.flaggedRowCount).toBe(2);
    const sheet = (await readSheet(file.contentBase64)).worksheets[0];
    expect(sheet.getRow(2).getCell(1).fill).toBeUndefined();
    expect(sheet.getRow(3).getCell(1).fill).toMatchObject({
      type: 'pattern',
      fgColor: { argb: 'FFFFF2CC' },
    });
    expect(sheet.getRow(4).getCell(3).value).toBe('');
  });

  it('un mes vacío produce solo el encabezado', async () => {
    const file = await service.generate(SCOPE, 2026, 1);
    const sheet = (await readSheet(file.contentBase64)).worksheets[0];
    expect(file.rowCount).toBe(0);
    expect(file.flaggedRowCount).toBe(0);
    expect(sheet.rowCount).toBe(1);
  });

  it('nombra el archivo y declara tipo y layout', async () => {
    const file = await service.generate(SCOPE, 2026, 3);
    expect(file.fileName).toBe('credito-fiscal-iva-2026-03.xlsx');
    expect(file.mimeType).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(file.layoutVersion).toBe('DGI-2015');
  });
});
