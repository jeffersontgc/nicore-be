import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';

import { TaxClassification } from '../../utils/enums';
import { VatDebitService } from './vat-debit.service';

const ZONE_EXPRESSION = "coalesce(NULLIF(bs.timezone, ''), st.timezone)";

describe('VatDebitService', () => {
  let service: VatDebitService;
  let query: jest.Mock;
  let salesRows: unknown[];
  let returnRows: unknown[];

  beforeEach(async () => {
    salesRows = [];
    returnRows = [];
    query = jest.fn((sql: string) => {
      if (sql.includes('count(*)')) {
        return Promise.resolve([
          { total: sql.includes('FROM sales') ? '7' : '2' },
        ]);
      }
      if (sql.includes('FROM sale_returns')) return Promise.resolve(returnRows);
      return Promise.resolve(salesRows);
    });
    const module = await Test.createTestingModule({
      providers: [
        VatDebitService,
        { provide: getDataSourceToken(), useValue: { query } },
      ],
    }).compile();
    service = module.get(VatDebitService);
  });

  it('devuelve siempre 4 líneas en orden fijo, con ceros si no hay datos', async () => {
    const result = await service.find(5, '2026-11-01', '2026-12-01');
    expect(result.lines.map((l) => l.classification)).toEqual([
      TaxClassification.GRAVADO,
      TaxClassification.EXENTO,
      TaxClassification.EXONERADO,
      TaxClassification.EXPORTACION,
    ]);
    expect(result.lines.every((l) => l.netBase === 0 && l.netVat === 0)).toBe(
      true,
    );
    expect(result.debitVat).toBe(0);
  });

  it('resta la devolución gravada de base e IVA', async () => {
    salesRows = [{ classification: 'GRAVADO', base: '100.00', vat: '15.00' }];
    returnRows = [{ classification: 'GRAVADO', base: '40.00', vat: '6.00' }];
    const result = await service.find(5, '2026-11-01', '2026-12-01');
    expect(result.lines[0]).toMatchObject({ netBase: 60, netVat: 9 });
    expect(result.debitVat).toBe(9);
  });

  it('una devolución exenta resta base pero no IVA', async () => {
    salesRows = [{ classification: 'EXENTO', base: '50.00', vat: '0' }];
    returnRows = [{ classification: 'EXENTO', base: '10.00', vat: '0' }];
    const result = await service.find(5, '2026-11-01', '2026-12-01');
    expect(result.lines[1]).toMatchObject({ netBase: 40, netVat: 0 });
    expect(result.debitVat).toBe(0);
  });

  it('redondea a 2 decimales', async () => {
    salesRows = [{ classification: 'GRAVADO', base: '10.005', vat: '1.5075' }];
    const result = await service.find(5, '2026-11-01', '2026-12-01');
    expect(result.lines[0].salesVat).toBe(1.51);
  });

  it('convierte los conteos de pg (string) a número', async () => {
    const result = await service.find(5, '2026-11-01', '2026-12-01');
    expect(result.saleCount).toBe(7);
    expect(result.saleReturnCount).toBe(2);
  });

  it('el SQL usa la zona de sucursal, excluye borradores/anuladas y solo devoluciones COMPLETED', async () => {
    await service.find(5, '2026-11-01', '2026-12-01');
    const sqls = (query.mock.calls as Array<[string, unknown[]]>).map(
      ([sql]) => sql,
    );
    const saleSqls = sqls.filter((s) => s.includes('FROM sales'));
    const returnSqls = sqls.filter((s) => s.includes('FROM sale_returns'));
    expect(saleSqls.length).toBe(2);
    expect(returnSqls.length).toBe(2);
    saleSqls.forEach((s) => {
      expect(s).toContain(`AT TIME ZONE ${ZONE_EXPRESSION}`);
      expect(s).toContain("NOT IN ('DRAFT', 'CANCELLED')");
    });
    returnSqls.forEach((s) => {
      expect(s).toContain(`AT TIME ZONE ${ZONE_EXPRESSION}`);
      expect(s).toContain("r.status = 'COMPLETED'");
    });
    const returnsGrouped = returnSqls.find((s) => s.includes('GROUP BY'));
    expect(returnsGrouped).toContain(
      "FILTER (WHERE cls.classification = 'GRAVADO')",
    );
    (query.mock.calls as Array<[string, unknown[]]>).forEach(([, params]) =>
      expect(params).toEqual([5, '2026-11-01', '2026-12-01']),
    );
  });
});
