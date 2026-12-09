import { monthRange } from './fiscal-period';

describe('monthRange', () => {
  it('cubre un mes normal', () => {
    expect(monthRange(2026, 11)).toEqual({
      from: '2026-11-01',
      to: '2026-12-01',
      lastDay: '2026-11-30',
    });
  });

  it('diciembre termina el 1 de enero del año siguiente', () => {
    expect(monthRange(2026, 12)).toEqual({
      from: '2026-12-01',
      to: '2027-01-01',
      lastDay: '2026-12-31',
    });
  });

  it('febrero bisiesto termina el 29', () => {
    expect(monthRange(2028, 2).lastDay).toBe('2028-02-29');
    expect(monthRange(2027, 2).lastDay).toBe('2027-02-28');
  });
});
