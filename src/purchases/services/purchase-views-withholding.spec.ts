import { TenantScope } from '../../common/tenant/tenant-scope';
import { SupplierViewsService } from '../../suppliers/services/supplier-views.service';
import { PurchaseViewsService } from './purchase-views.service';

const SCOPE = new TenantScope(1, 1, [5], 5);

const invoiceRow = {
  uuid: 'p-1',
  purchase_number: 'FC-000001',
  supplier_invoice_number: 'F-1',
  status: 'PARTIALLY_PAID',
  supplier_uuid: 's-1',
  supplier_name: 'Distribuidora',
  branch_name: 'Central',
  purchase_date: '2026-12-08',
  due_date: null,
  supplier_invoice_date: '2026-12-08',
  supplier_tax_id: 'J0310000000001',
  tax_adjustment: '0',
  vat_credit_status: 'CREDITABLE',
  days_overdue: null,
  subtotal: '10000',
  tax_total: '1500',
  total: '11500',
  paid_total: '3000',
  withheld_amount: '200',
  pending: '8300',
  created_at: '2026-12-08T10:00:00Z',
  line_count: '1',
  ir_uuid: 'ret-1',
  ir_number: 'RET-000001',
  ir_code: '22',
  ir_rate: '0.0200',
  ir_base_amount: '10000',
  ir_amount: '200',
  ir_withheld_on: '2026-12-08',
};

/**
 * Todo SQL que calcula «lo que se debe» de una compra tiene que restar lo
 * retenido: con `total − pagado` a secas, la pantalla mostraría de más.
 */
describe('saldo pendiente de compras con retención IR', () => {
  describe('PurchaseViewsService', () => {
    let query: jest.Mock;
    let service: PurchaseViewsService;

    beforeEach(() => {
      query = jest.fn();
      service = new PurchaseViewsService({ query } as never);
    });

    const sqlOf = (index: number) => (query.mock.calls as string[][])[index][0];

    it('findInvoices: pendiente neto en la fila, el filtro, el orden y los totales', async () => {
      query
        .mockResolvedValueOnce([invoiceRow])
        .mockResolvedValueOnce([{ total: '1', pending: '8300', overdue: '0' }]);

      const view = await service.findInvoices(SCOPE, {
        page: 1,
        take: 20,
        unpaidOnly: true,
      } as never);

      const rowsSql = sqlOf(0);
      expect(rowsSql).toContain(
        '(p.total - p.paid_total - p.withheld_amount) AS pending',
      );
      expect(rowsSql).toContain(
        'p.total - p.paid_total - p.withheld_amount > 0',
      );
      expect(rowsSql).not.toMatch(
        /p\.total - p\.paid_total(?! - p\.withheld_amount)/,
      );
      expect(sqlOf(1)).toContain('p.total - p.paid_total - p.withheld_amount');
      expect(sqlOf(1)).not.toMatch(
        /p\.total - p\.paid_total(?! - p\.withheld_amount)/,
      );

      expect(view.data[0]).toEqual(
        expect.objectContaining({
          total: 11500,
          paidTotal: 3000,
          withheldAmount: 200,
          pending: 8300,
          irWithholding: {
            uuid: 'ret-1',
            number: 'RET-000001',
            code: '22',
            rate: 0.02,
            baseAmount: 10000,
            amount: 200,
            withheldOn: '2026-12-08',
          },
        }),
      );
      expect(view.pendingTotal).toBe(8300);
    });

    it('una factura sin retención activa trae irWithholding nulo y withheldAmount 0', async () => {
      query
        .mockResolvedValueOnce([
          {
            ...invoiceRow,
            withheld_amount: '0',
            pending: '8500',
            ir_uuid: null,
          },
        ])
        .mockResolvedValueOnce([{ total: '1', pending: '8500', overdue: '0' }]);
      const view = await service.findInvoices(SCOPE, {
        page: 1,
        take: 20,
      } as never);
      expect(view.data[0].irWithholding).toBeNull();
      expect(view.data[0].withheldAmount).toBe(0);
    });

    it('findPayables: la deuda por proveedor sale neta de retenciones', async () => {
      query.mockResolvedValueOnce([]);
      await service.findPayables(SCOPE);
      const sql = sqlOf(0);
      expect(sql).toContain('sum(p.total - p.paid_total - p.withheld_amount)');
      expect(sql).toContain('p.total - p.paid_total - p.withheld_amount > 0');
      expect(sql).not.toMatch(
        /p\.total - p\.paid_total(?! - p\.withheld_amount)/,
      );
    });
  });

  describe('SupplierViewsService', () => {
    it('la deuda de la lista de proveedores resta lo retenido', () => {
      const service = new SupplierViewsService({ query: jest.fn() } as never);
      const sql = (
        service as unknown as { debtLateral: () => string }
      ).debtLateral();
      expect(sql).toContain('sum(p.total - p.paid_total - p.withheld_amount)');
      expect(sql).not.toMatch(
        /p\.total - p\.paid_total(?! - p\.withheld_amount)/,
      );
    });

    it('el estado de cuenta suma WITHHOLDING_VOID y resta WITHHOLDING', () => {
      const service = new SupplierViewsService({ query: jest.fn() } as never);
      const internals = service as unknown as {
        sign: (type: string, amount: number) => number;
      };
      expect(internals.sign('PURCHASE', 100)).toBe(100);
      expect(internals.sign('WITHHOLDING_VOID', 200)).toBe(200);
      expect(internals.sign('WITHHOLDING', 200)).toBe(-200);
      expect(internals.sign('PAYMENT', 50)).toBe(-50);
      expect(internals.sign('RETURN', 50)).toBe(-50);
      expect(internals.sign('REVERSAL', 50)).toBe(-50);
    });
  });
});
