import { Customer } from '../../../customers/entities/customer.entity';
import { CustomersWriteService } from '../../../customers/services/customers-write.service';
import { ExchangeRatesService } from '../../../exchange-rates/services/exchange-rates.service';
import { Supplier } from '../../../suppliers/entities/supplier.entity';
import { SuppliersWriteService } from '../../../suppliers/services/suppliers-write.service';
import {
  CustomerType,
  ExchangeRateSource,
  SupplierType,
} from '../../../utils/enums';
import { CUSTOMERS, DEMO, SUPPLIERS } from './data';
import { DemoContext, daysAgo, money } from './context';

/**
 * Con quién trata la tienda: clientes, proveedores y la tasa del dólar.
 *
 * Van juntos porque son las tres agendas que hay que tener antes de poder
 * comprar o vender, y ninguna tiene lógica propia que merezca su propio archivo.
 */

export interface PartnerIndex {
  /** `key` → uuid del cliente. */
  customerByKey: Map<string, string>;
  /** `key` → uuid del proveedor. */
  supplierByKey: Map<string, string>;
  /** Los que tienen crédito, para poder fiarles. */
  creditCustomerKeys: string[];
}

export const seedPartners = async (ctx: DemoContext): Promise<PartnerIndex> => {
  const customers = ctx.get(CustomersWriteService);
  const suppliers = ctx.get(SuppliersWriteService);
  const rates = ctx.get(ExchangeRatesService);

  const customerRepo = ctx.dataSource.getRepository(Customer);
  const supplierRepo = ctx.dataSource.getRepository(Supplier);

  // ─── Clientes ─────────────────────────────────────────────────────────────

  const customerByKey = new Map<string, string>();

  for (const item of CUSTOMERS) {
    const name =
      item.type === 'BUSINESS'
        ? { businessName: item.businessName }
        : { firstname: item.firstname, lastname: item.lastname };

    const marker = item.type === 'BUSINESS' ? item.businessName : item.phone;

    let row = await customerRepo.findOne({
      where:
        item.type === 'BUSINESS'
          ? { storeId: ctx.storeId, businessName: marker }
          : { storeId: ctx.storeId, phone: marker },
    });

    if (!row) {
      await customers.create(ctx.scope, {
        storeUuid: ctx.storeUuid,
        type: item.type as CustomerType,
        ...name,
        identityDocument:
          'identityDocument' in item ? item.identityDocument : undefined,
        taxId: 'taxId' in item ? item.taxId : undefined,
        email: 'email' in item ? item.email : undefined,
        phone: item.phone,
        creditEnabled: item.creditEnabled,
        creditLimit: item.creditLimit,
      });

      row = await customerRepo.findOneOrFail({
        where:
          item.type === 'BUSINESS'
            ? { storeId: ctx.storeId, businessName: marker }
            : { storeId: ctx.storeId, phone: marker },
      });

      // La dirección hace falta para las entregas: sin ella no hay a dónde
      // llevar el pedido, y el reparto se queda sin escenario.
      await customers.addAddress(ctx.scope, {
        storeUuid: ctx.storeUuid,
        customerUuid: row.uuid,
        label: 'Principal',
        address: item.address,
        city: item.city,
        isDefault: true,
      });
    }

    customerByKey.set(item.key, row.uuid);
  }

  ctx.log('clientes', `${customerByKey.size} con su dirección`);

  // ─── Proveedores ──────────────────────────────────────────────────────────

  const supplierByKey = new Map<string, string>();

  for (const item of SUPPLIERS) {
    let row = await supplierRepo.findOne({
      where: { storeId: ctx.storeId, supplierCode: item.code },
    });

    if (!row) {
      await suppliers.create(ctx.scope, {
        storeUuid: ctx.storeUuid,
        type: item.type as SupplierType,
        businessName: 'businessName' in item ? item.businessName : undefined,
        firstname: 'firstname' in item ? item.firstname : undefined,
        lastname: 'lastname' in item ? item.lastname : undefined,
        supplierCode: item.code,
        taxId: 'taxId' in item ? item.taxId : undefined,
        email: 'email' in item ? item.email : undefined,
        phone: item.phone,
        paymentTermsDays: item.paymentTermsDays,
        creditLimit: item.creditLimit,
      });

      row = await supplierRepo.findOneOrFail({
        where: { storeId: ctx.storeId, supplierCode: item.code },
      });
    }

    supplierByKey.set(item.key, row.uuid);
  }

  ctx.log('proveedores', `${supplierByKey.size} en la agenda`);

  // ─── La tasa del dólar ────────────────────────────────────────────────────
  //
  // El córdoba se desliza, así que se siembra una serie y no un valor suelto:
  // con un solo punto el gráfico del histórico no tiene nada que dibujar y la
  // brecha entre la oficial y la del negocio no se puede comparar.

  let registered = 0;
  for (let back = DEMO.historyDays; back >= 0; back -= 3) {
    const date = daysAgo(ctx.timezone, back);
    // Arranca en 36.60 y sube unos céntimos cada tres días, como en la vida.
    const official = money(36.6 + (DEMO.historyDays - back) * 0.006);

    await rates
      .registerRate({
        fromCurrencyCode: 'USD',
        toCurrencyCode: DEMO.currencyCode,
        rate: official,
        rateDate: date,
        source: ExchangeRateSource.OFFICIAL,
      })
      .catch(() => undefined);

    // La de la tienda va unos céntimos arriba: es con la que cambia en el
    // mostrador, y la brecha es justo lo que la pantalla enseña.
    await rates
      .registerRate({
        fromCurrencyCode: 'USD',
        toCurrencyCode: DEMO.currencyCode,
        rate: money(official + 0.35),
        rateDate: date,
        source: ExchangeRateSource.COMMERCIAL,
        storeUuid: ctx.storeUuid,
      })
      .catch(() => undefined);

    registered += 2;
  }

  ctx.log('tipo de cambio', `${registered} tasas, oficial y de la tienda`);

  return {
    customerByKey,
    supplierByKey,
    creditCustomerKeys: CUSTOMERS.filter((item) => item.creditEnabled).map(
      (item) => item.key,
    ),
  };
};
