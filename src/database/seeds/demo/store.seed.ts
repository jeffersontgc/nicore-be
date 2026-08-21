import { DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../../common/tenant/tenant-scope';
import { PaymentMethod } from '../../../sales/entities/payment-method.entity';
import { CashRegistersService } from '../../../cash-registers/services/cash-registers.service';
import { Module as ModuleEntity } from '../../../subscriptions/entities/module.entity';
import { StoreModule } from '../../../subscriptions/entities/store-module.entity';
import { BusinessType } from '../../../stores/entities/business-type.entity';
import { StoreBranch } from '../../../stores/entities/store-branch.entity';
import { Store } from '../../../stores/entities/store.entity';
import { PlatformStoresService } from '../../../stores/services/platform-stores.service';
import { StoreConfigService } from '../../../stores/services/store-config.service';
import { UserTenant } from '../../../users/entities/user-tenant.entity';
import { User } from '../../../users/entities/user.entity';
import { PaymentMethodType, RoleScope } from '../../../utils/enums';
import { DEMO, PAYMENT_METHODS, REGISTERS } from './data';
import { DemoContext, log } from './context';
import { INestApplicationContext } from '@nestjs/common';

/**
 * La tienda: dueño, sucursal, plan, módulos, métodos de pago y cajas.
 *
 * Pasa por `PlatformStoresService.create`, que es la misma vía que usa el
 * console cuando se vende una tienda. Así la demo arranca con exactamente lo
 * que arranca un cliente real, ni más ni menos — y lo que le falte para operar
 * se ve acá, en el mismo sitio donde hay que arreglarlo.
 */

/** El usuario de plataforma. `create` necesita saber quién dio de alta la tienda. */
const systemUserId = async (dataSource: DataSource): Promise<number> => {
  const membership = await dataSource.getRepository(UserTenant).findOne({
    where: { role: { scope: RoleScope.SYSTEM } },
    relations: { user: true, role: true },
    order: { id: 'ASC' },
  });

  if (!membership) {
    throw new Error(
      'No hay usuario de plataforma. Corré primero `yarn seed:system`.',
    );
  }
  return membership.user.id;
};

/**
 * Enciende **todos** los módulos de la tienda demo.
 *
 * `platform-stores.create` enciende el stack del tipo de negocio, y el de
 * ferretería no incluye personal, comisiones, gastos, contabilidad ni entregas:
 * son módulos que se le ofrecen aparte a quien los pide. La tienda demo existe
 * para recorrer el sistema entero, así que se le encienden todos **a propósito**
 * y no por descuido del stack.
 */
const enableEveryModule = async (
  dataSource: DataSource,
  storeId: number,
  updatedBy: number,
): Promise<number> => {
  const modules = await dataSource.getRepository(ModuleEntity).find({
    where: { isActive: true },
  });
  const already = await dataSource.getRepository(StoreModule).find({
    where: { storeId },
  });
  const have = new Set(already.map((row) => row.moduleId));

  const missing = modules.filter((item) => !have.has(item.id));
  if (missing.length > 0) {
    await dataSource.getRepository(StoreModule).save(
      missing.map((item) =>
        dataSource.getRepository(StoreModule).create({
          storeId,
          moduleId: item.id,
          isEnabled: true,
          updatedBy,
        }),
      ),
    );
  }

  // Los que ya estaban pero apagados también se encienden.
  await dataSource
    .getRepository(StoreModule)
    .update({ storeId, isEnabled: false }, { isEnabled: true, updatedBy });

  return missing.length;
};

/**
 * Los métodos de pago, **solo si faltan**.
 *
 * Ya los crea `PlatformStoresService.create`, y los crea porque esta siembra
 * descubrió que no lo hacía: `CheckoutService` rechaza cualquier venta sin un
 * método de pago, así que una tienda recién vendida desde el console quedaba
 * inservible hasta que alguien los insertaba a mano en la base.
 *
 * Esto se queda por dos razones: sembrar sobre una tienda creada **antes** del
 * arreglo, y que la siembra no dependa de que el alta siga haciéndolo. En una
 * tienda nueva no escribe nada.
 */
const seedPaymentMethods = async (
  dataSource: DataSource,
  storeId: number,
): Promise<number> => {
  const repo = dataSource.getRepository(PaymentMethod);
  const existing = await repo.find({ where: { storeId } });
  const have = new Set(existing.map((row) => row.code));

  const missing = PAYMENT_METHODS.filter((item) => !have.has(item.code));
  if (missing.length === 0) return 0;

  await repo.save(
    missing.map((item) =>
      repo.create({
        // El uuid lo pone quien inserta: la columna no tiene generador por
        // defecto, y los servicios que crean estas filas tampoco existen.
        uuid: uuidv4(),
        storeId,
        code: item.code,
        name: item.name,
        type: item.type as PaymentMethodType,
        allowsChange: item.allowsChange,
        requiresReference: item.requiresReference,
        isActive: true,
      }),
    ),
  );
  return missing.length;
};

/** Construye el contexto que usan los demás sembradores. */
export const seedStore = async (
  app: INestApplicationContext,
): Promise<DemoContext> => {
  const dataSource = app.get(DataSource);
  const stores = app.get(PlatformStoresService, { strict: false });
  const registers = app.get(CashRegistersService, { strict: false });

  const get = <T>(token: new (...args: never[]) => T): T =>
    app.get(token, { strict: false });

  // ─── ¿Ya existe? ──────────────────────────────────────────────────────────
  //
  // La siembra es idempotente: se reconoce por el correo del dueño, que es
  // único en toda la plataforma. Volver a correrla sobre una tienda ya sembrada
  // reutiliza la que hay en vez de fallar con un conflicto de correo.

  const owner = await dataSource.getRepository(User).findOne({
    where: { email: DEMO.ownerEmail },
    withDeleted: true,
  });

  if (!owner) {
    log('tienda', `creando ${DEMO.storeName}`);

    const businessType = await dataSource.getRepository(BusinessType).findOne({
      where: { code: DEMO.businessTypeCode },
    });
    if (!businessType) {
      throw new Error(
        `No existe el tipo de negocio ${DEMO.businessTypeCode}. Corré las migraciones.`,
      );
    }

    await stores.create(
      {
        ownerFirstname: 'Lorena',
        ownerLastname: 'Irigoyen',
        ownerEmail: DEMO.ownerEmail,
        ownerPassword: DEMO.ownerPassword,
        ownerPhone: '88990011',
        name: DEMO.storeName,
        legalName: DEMO.legalName,
        taxId: DEMO.taxId,
        phone: DEMO.phone,
        address: DEMO.address,
        businessTypeUuid: businessType.uuid,
        currencyCode: DEMO.currencyCode,
        // Con IVA: es lo que hace interesante el catálogo y los informes. El
        // precio de ferretería en Nicaragua se muestra con impuesto incluido.
        taxEnabled: true,
        allowCreditSales: true,
        defaultCreditLimit: 20000,
        planCode: DEMO.planCode,
        branchName: DEMO.branchName,
      },
      await systemUserId(dataSource),
    );
  } else {
    log('tienda', `${DEMO.storeName} ya existe, se reutiliza`);
  }

  // ─── Resolver los identificadores ─────────────────────────────────────────

  const user = await dataSource.getRepository(User).findOneOrFail({
    where: { email: DEMO.ownerEmail },
  });

  const membership = await dataSource
    .getRepository(UserTenant)
    .findOneOrFail({ where: { userId: user.id }, relations: { role: true } });

  const store = await dataSource.getRepository(Store).findOneOrFail({
    where: { userTenantId: membership.id },
  });

  const branch = await dataSource.getRepository(StoreBranch).findOneOrFail({
    where: { storeId: store.id, isMain: true },
  });

  // ─── Lo que le falta para operar ──────────────────────────────────────────

  const enabled = await enableEveryModule(dataSource, store.id, user.id);
  if (enabled > 0) log('módulos', `${enabled} encendidos además del stack`);

  const methods = await seedPaymentMethods(dataSource, store.id);
  if (methods > 0) log('métodos de pago', `${methods} creados`);

  const scope = new TenantScope(user.id, membership.id, [store.id], store.id);

  // Dos cajas: con una sola, dos vendedores no pueden tener turno abierto a la
  // vez y las ventas de la demo saldrían todas de la misma persona.
  for (const item of REGISTERS) {
    const exists = await dataSource.query<{ id: number }[]>(
      `SELECT id FROM cash_registers WHERE store_id = $1 AND code = $2`,
      [store.id, item.code],
    );
    if (exists.length > 0) continue;

    await registers.create(scope, {
      storeUuid: store.uuid,
      branchUuid: branch.uuid,
      name: item.name,
      code: item.code,
    });
  }

  // La zona de la tienda manda en todo lo que diga "hoy". Se lee de la fila y
  // no de la constante: si alguien la cambia, la siembra la sigue.
  const timezone = store.timezone ?? DEMO.timezone;

  // ─── Las comisiones, por el servicio de verdad ────────────────────────────
  //
  // El alta de plataforma no acepta el interruptor de comisiones —se pactan
  // igual que el fiado, pero el input no lo lleva—, así que se enciende con la
  // misma mutación que usa el dueño. Hace falta: desde que el motor **respeta**
  // el interruptor, una tienda demo con comisiones y el interruptor apagado no
  // podría devengar nada.
  const config = get<StoreConfigService>(StoreConfigService);
  await config.updateSettings(
    { storeUuid: store.uuid, commissionEnabled: true },
    scope,
    user.id,
  );

  log('tienda', `lista · ${store.name} · ${branch.name} · ${timezone}`);

  return {
    app,
    dataSource,
    scope,
    ownerUserId: user.id,
    ownerTenantId: membership.id,
    ownerEmail: DEMO.ownerEmail,
    storeId: store.id,
    storeUuid: store.uuid,
    storeName: store.name,
    branchId: branch.id,
    branchUuid: branch.uuid,
    timezone,
    log,
    get,
  };
};
