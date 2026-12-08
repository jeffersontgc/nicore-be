import { FiscalRegime } from '../../utils/enums';
import {
  INVOICE_ERROR_NO_LEGAL_NAME,
  INVOICE_ERROR_NO_REGIME,
  INVOICE_ERROR_NO_SERIES,
  INVOICE_ERROR_NO_TAX_ID,
  InvoiceIssuerService,
} from './invoice-issuer.service';

const VALID_RUC = 'J0310000000001';

const buildRow = (overrides: Record<string, unknown> = {}) => ({
  fiscal_regime: FiscalRegime.GENERAL,
  tax_id: VALID_RUC,
  legal_name: 'Pulpería Doña Ana S.A.',
  invoice_series: 'A',
  dgi_authorization_number: 'AUT-123',
  dgi_authorization_date: '2026-01-15',
  ...overrides,
});

describe('InvoiceIssuerService', () => {
  const service = new InvoiceIssuerService();
  let query: jest.Mock;

  const resolve = (row: Record<string, unknown>, lock = false) => {
    query = jest.fn().mockResolvedValue([row]);
    return service.resolve({ query } as never, 5, 7, { lock });
  };

  it('GENERAL completo queda disponible con su serie y autorización', async () => {
    const state = await resolve(buildRow());
    expect(state).toEqual({
      isAvailable: true,
      unavailableReason: null,
      series: 'A',
      fiscalRegime: FiscalRegime.GENERAL,
      dgiAuthorizationNumber: 'AUT-123',
      dgiAuthorizationDate: '2026-01-15',
    });
  });

  it('CUOTA_FIJA completo queda disponible', async () => {
    const state = await resolve(
      buildRow({ fiscal_regime: FiscalRegime.CUOTA_FIJA }),
    );
    expect(state.isAvailable).toBe(true);
  });

  it('sin autorización sigue disponible', async () => {
    const state = await resolve(
      buildRow({
        dgi_authorization_number: null,
        dgi_authorization_date: null,
      }),
    );
    expect(state.isAvailable).toBe(true);
    expect(state.dgiAuthorizationNumber).toBeNull();
  });

  it.each([
    [
      'régimen sin declarar (E1)',
      { fiscal_regime: null },
      INVOICE_ERROR_NO_REGIME,
    ],
    ['RUC ausente (E2)', { tax_id: null }, INVOICE_ERROR_NO_TAX_ID],
    ['RUC inválido (E2)', { tax_id: '123' }, INVOICE_ERROR_NO_TAX_ID],
    [
      'razón social vacía (E3)',
      { legal_name: '  ' },
      INVOICE_ERROR_NO_LEGAL_NAME,
    ],
    ['sin serie (E4)', { invoice_series: null }, INVOICE_ERROR_NO_SERIES],
  ])('%s', async (_label, overrides, message) => {
    const state = await resolve(buildRow(overrides));
    expect(state.isAvailable).toBe(false);
    expect(state.unavailableReason).toBe(message);
  });

  it('respeta el orden E1, E2, E3, E4 cuando falta todo', async () => {
    const state = await resolve(
      buildRow({
        fiscal_regime: null,
        tax_id: null,
        legal_name: null,
        invoice_series: null,
      }),
    );
    expect(state.unavailableReason).toBe(INVOICE_ERROR_NO_REGIME);
  });

  it('acepta un RUC con guiones guardado sin normalizar', async () => {
    const state = await resolve(buildRow({ tax_id: 'j031-0000000001' }));
    expect(state.isAvailable).toBe(true);
  });

  it('con lock: true la consulta lleva FOR SHARE; sin él, no', async () => {
    await resolve(buildRow(), true);
    expect((query.mock.calls as unknown[][])[0][0]).toContain('FOR SHARE OF b');
    await resolve(buildRow(), false);
    expect((query.mock.calls as unknown[][])[0][0]).not.toContain('FOR SHARE');
  });
});
