import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';

import { AccountingPeriodStatus } from '../../utils/enums';
import { AccountingSetupService } from './accounting-setup.service';
import { PostingService } from './posting.service';

// `uuid` publica ESM y jest no lo transforma; estos tests no generan ids.
jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));

const SALE_INPUT = {
  storeId: 1,
  saleId: 77,
  saleNumber: 'V-000077',
  reason: 'Error de cobro',
  userId: 9,
};

describe('PostingService (reversas)', () => {
  let service: PostingService;
  let setup: { todayInStore: jest.Mock; ensurePeriod: jest.Mock };
  let query: jest.Mock;
  let manager: EntityManager;

  beforeEach(async () => {
    setup = { todayInStore: jest.fn(), ensurePeriod: jest.fn() };
    query = jest.fn();
    manager = { query } as unknown as EntityManager;

    const module = await Test.createTestingModule({
      providers: [
        PostingService,
        { provide: getDataSourceToken(), useValue: {} },
        { provide: AccountingSetupService, useValue: setup },
      ],
    }).compile();
    service = module.get(PostingService);
  });

  describe('reverseSaleEntry', () => {
    it('no escribe nada si la venta no tiene asiento SALE', async () => {
      query.mockResolvedValueOnce([]);
      const writeReversal = jest.spyOn(service, 'writeReversal');

      await expect(
        service.reverseSaleEntry(manager, SALE_INPUT),
      ).resolves.toBeNull();
      expect(writeReversal).not.toHaveBeenCalled();
    });

    it('es idempotente si el asiento ya está revertido', async () => {
      query
        .mockResolvedValueOnce([
          { id: '5', entry_number: 'VEN-000005', status: 'POSTED' },
        ])
        .mockResolvedValueOnce([{ found: '1' }]);
      const writeReversal = jest.spyOn(service, 'writeReversal');

      await expect(
        service.reverseSaleEntry(manager, SALE_INPUT),
      ).resolves.toBeNull();
      expect(writeReversal).not.toHaveBeenCalled();
    });

    it('rechaza un asiento que no está POSTED', async () => {
      query.mockResolvedValueOnce([
        { id: '5', entry_number: 'VEN-000005', status: 'DRAFT' },
      ]);

      await expect(
        service.reverseSaleEntry(manager, SALE_INPUT),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it.each([AccountingPeriodStatus.CLOSED, AccountingPeriodStatus.LOCKED])(
      'falla con período de hoy %s y no escribe',
      async (status) => {
        query
          .mockResolvedValueOnce([
            { id: '5', entry_number: 'VEN-000005', status: 'POSTED' },
          ])
          .mockResolvedValueOnce([]);
        setup.todayInStore.mockResolvedValue('2026-12-08');
        setup.ensurePeriod.mockResolvedValue({ id: 3, status });
        const writeReversal = jest.spyOn(service, 'writeReversal');

        await expect(
          service.reverseSaleEntry(manager, SALE_INPUT),
        ).rejects.toThrow(/período contable/);
        expect(writeReversal).not.toHaveBeenCalled();
      },
    );

    it('escribe el contrario SALE_CANCEL en VEN para un asiento POSTED', async () => {
      query
        .mockResolvedValueOnce([
          { id: '5', entry_number: 'VEN-000005', status: 'POSTED' },
        ])
        .mockResolvedValueOnce([]);
      setup.todayInStore.mockResolvedValue('2026-12-08');
      setup.ensurePeriod.mockResolvedValue({
        id: 3,
        status: AccountingPeriodStatus.OPEN,
      });
      const writeReversal = jest
        .spyOn(service, 'writeReversal')
        .mockResolvedValue({ id: 6, entryNumber: 'VEN-000006' });

      await expect(
        service.reverseSaleEntry(manager, SALE_INPUT),
      ).resolves.toEqual({ id: 6, entryNumber: 'VEN-000006' });
      expect(writeReversal).toHaveBeenCalledWith(
        manager,
        { id: 5, storeId: 1, entryNumber: 'VEN-000005' },
        expect.objectContaining({
          journalCode: 'VEN',
          sourceType: 'SALE_CANCEL',
          sourceId: '77',
          userId: 9,
        }),
      );
    });

    it('devuelve null sin lanzar si ya existía el SALE_CANCEL', async () => {
      query
        .mockResolvedValueOnce([
          { id: '5', entry_number: 'VEN-000005', status: 'POSTED' },
        ])
        .mockResolvedValueOnce([]);
      setup.todayInStore.mockResolvedValue('2026-12-08');
      setup.ensurePeriod.mockResolvedValue({
        id: 3,
        status: AccountingPeriodStatus.OPEN,
      });
      jest.spyOn(service, 'writeReversal').mockResolvedValue(null);

      await expect(
        service.reverseSaleEntry(manager, SALE_INPUT),
      ).resolves.toBeNull();
    });
  });

  describe('writeReversal', () => {
    const original = { id: 5, storeId: 1, entryNumber: 'VEN-000005' };
    const input = {
      journalCode: 'VEN',
      description: 'Anulación',
      sourceType: 'SALE_CANCEL',
      sourceId: '77',
      reference: 'V-000077',
      userId: 9,
    };

    it('invierte cargos y abonos conservando cuentas, importes y cliente', async () => {
      const line = (
        account: string,
        debit: string,
        credit: string,
        customer: string | null = null,
      ) => ({
        account_id: account,
        debit,
        credit,
        description: null,
        customer_id: customer,
        supplier_id: null,
        employee_id: null,
        reference: 'V-000077',
      });
      query.mockResolvedValueOnce([
        line('1', '50.00', '0.00'), // caja
        line('2', '30.00', '0.00'), // banco
        line('3', '20.00', '0.00', '8'), // fiado
        line('4', '0.00', '86.96'), // ventas
        line('5', '0.00', '13.04'), // IVA
        line('6', '60.00', '0.00'), // costo
        line('7', '0.00', '60.00'), // inventario
      ]);
      setup.todayInStore.mockResolvedValue('2026-12-08');
      const write = jest.spyOn(service, 'write').mockResolvedValue(6);
      query
        .mockResolvedValueOnce(undefined) // UPDATE reversed_entry_id
        .mockResolvedValueOnce([{ entry_number: 'VEN-000006' }]);

      const result = await service.writeReversal(manager, original, input);

      expect(result).toEqual({ id: 6, entryNumber: 'VEN-000006' });
      const written = write.mock.calls[0][1];
      expect(written.date).toBe('2026-12-08');
      expect(
        written.lines.map((l) => [
          l.accountId,
          l.debit,
          l.credit,
          l.customerId,
        ]),
      ).toEqual([
        [1, 0, 50, null],
        [2, 0, 30, null],
        [3, 0, 20, 8],
        [4, 86.96, 0, null],
        [5, 13.04, 0, null],
        [6, 0, 60, null],
        [7, 60, 0, null],
      ]);
    });

    it('no enlaza reversed_entry_id si write no insertó', async () => {
      query.mockResolvedValueOnce([]);
      setup.todayInStore.mockResolvedValue('2026-12-08');
      jest.spyOn(service, 'write').mockResolvedValue(null);

      await expect(
        service.writeReversal(manager, original, input),
      ).resolves.toBeNull();
      // Solo la SELECT de líneas: ningún UPDATE.
      expect(query).toHaveBeenCalledTimes(1);
    });
  });
});
