import { INestApplicationContext, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';

import { AppModule } from '../../../app.module';
import { TenantScope } from '../../../common/tenant/tenant-scope';

/**
 * Contexto compartido por los sembradores de la tienda de demostración.
 *
 * ## Por qué van contra los servicios y no contra SQL
 *
 * Sembrar por `INSERT` es más corto y **produce una tienda que no existe**. Una
 * venta no es una fila en `sales`: es una fila en `sales`, sus líneas, su
 * movimiento de inventario, su movimiento de caja, su cargo a la cuenta de
 * crédito del cliente y su asiento contable. Escribir solo la primera deja un
 * escenario que se ve bien en una pantalla y miente en las otras seis.
 *
 * Ya pasó dos veces mientras se construían estos módulos: una siembra por SQL
 * dejó una venta al fiado **sin su cargo de crédito**, y el motor de comisiones
 * —que calcula lo cobrado como `abonado + (fiado − lo que sigue abierto)`— la
 * leyó como cobrada entera y pagó 800 córdobas en vez de 320. El fallo no
 * estaba en el motor.
 *
 * Así que estos sembradores llaman a `CheckoutService.createSale`,
 * `ExpensesWriteService.create`, `CommissionEngineService.accrue` y los demás.
 * Es más lento y más verboso, y a cambio **lo que queda en la base es lo que
 * habría quedado si alguien hubiera usado la aplicación**.
 *
 * ## Lo que esto sí escribe a mano
 *
 * Tres cosas, y ninguna por comodidad.
 *
 * - **Las fechas.** Los servicios sellan con `CURRENT_TIMESTAMP`, que es lo
 *   correcto en producción y deja una demo con trescientas operaciones del mismo
 *   minuto. Después de crear cada venta se mueve su instante al día que le toca,
 *   y con él sus pagos, su movimiento de caja, su cargo al fiado y su movimiento
 *   de inventario: las seis tablas juntas o ninguna.
 * - **`sale_sellers`.** El punto de venta todavía no reparte una venta entre
 *   varios vendedores; la atribución va por `employee_users`. Se escribe a mano
 *   en dos ventas para que el reparto por porcentaje tenga un caso vivo.
 * - **Los métodos de pago, solo si faltan.** Ya los crea
 *   `PlatformStoresService.create` —lo arregló esta misma siembra, que descubrió
 *   que una tienda recién dada de alta no podía vender— así que en una tienda
 *   nueva esto no escribe nada. Se conserva para poder sembrar sobre una tienda
 *   creada antes del arreglo.
 */
export interface DemoContext {
  app: INestApplicationContext;
  dataSource: DataSource;

  /** Alcance del dueño, con la tienda demo ya elegida. */
  scope: TenantScope;

  ownerUserId: number;
  ownerTenantId: number;
  ownerEmail: string;

  storeId: number;
  storeUuid: string;
  storeName: string;

  branchId: number;
  branchUuid: string;

  /** La de la tienda. Todo lo que dice "hoy" se resuelve con ella. */
  timezone: string;

  log: (step: string, detail?: string) => void;
  /** Resuelve un servicio del contenedor sin importar en qué módulo viva. */
  get: <T>(token: new (...args: never[]) => T) => T;
}

/** Lo que la siembra deja escrito, para el resumen del final. */
export interface SeedTally {
  [label: string]: number | string;
}

const logger = new Logger('demo-seed');

/**
 * Levanta el contenedor de Nest sin servidor HTTP.
 *
 * `createApplicationContext` y no `create`: no hace falta abrir un puerto para
 * llamar a un servicio, y abrirlo choca con la instancia de desarrollo que casi
 * siempre está corriendo en el 3000.
 */
export const openApp = async (): Promise<INestApplicationContext> => {
  // `log` incluido: sin él el contenedor filtra los avisos del propio sembrador
  // y la siembra corre en silencio, que es justo lo contrario de lo que hace
  // falta cuando algo tarda cien segundos. Se dejan fuera `debug` y `verbose`,
  // que son ruido de arranque de Nest.
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  app.enableShutdownHooks();
  return app;
};

/**
 * Hoy en la zona de la tienda, en `YYYY-MM-DD`.
 *
 * **No vale `new Date().toISOString().slice(0, 10)`.** Eso es UTC, y en
 * Nicaragua —seis horas detrás— desde las seis de la tarde devuelve el día
 * siguiente. Una venta sembrada "hoy" caería mañana, y los informes del rango
 * no la verían.
 */
export const today = (timezone: string): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

/** `YYYY-MM-DD` de hace `n` días, en la zona de la tienda. */
export const daysAgo = (timezone: string, n: number): string => {
  const base = new Date(`${today(timezone)}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() - n);
  return base.toISOString().slice(0, 10);
};

/**
 * Un instante concreto de un día, en la zona de la tienda.
 *
 * Se usa para mover hacia atrás la fecha de una venta o de un fichaje después
 * de crearlos: los servicios los sellan con `CURRENT_TIMESTAMP` —que es lo
 * correcto en producción— y una tienda de demostración necesita un mes de
 * historia, no treinta operaciones del mismo minuto.
 */
export const instantAt = (
  timezone: string,
  date: string,
  time: string,
): string => `${date} ${time} ${offsetOf(timezone, date)}`;

/**
 * El desplazamiento de la zona en una fecha dada, como `-06:00`.
 *
 * Se calcula en vez de escribirlo porque una zona con horario de verano cambia
 * a media serie, y una constante dejaría media historia corrida una hora.
 */
const offsetOf = (timezone: string, date: string): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    timeZoneName: 'longOffset',
  }).formatToParts(new Date(`${date}T12:00:00Z`));

  const name = parts.find((part) => part.type === 'timeZoneName')?.value ?? '';
  const match = /GMT([+-]\d{2}:\d{2})/.exec(name);
  return match ? match[1] : '+00:00';
};

export const log = (step: string, detail?: string): void => {
  logger.log(detail ? `${step} — ${detail}` : step);
};

/** Redondeo a dos decimales. Los importes se comparan en céntimos enteros. */
export const money = (value: number): number => Math.round(value * 100) / 100;

/**
 * Un número pseudoaleatorio **reproducible**.
 *
 * `Math.random()` daría una tienda distinta en cada siembra, y entonces "el
 * informe da 48 320" deja de poder comprobarse. Con semilla fija, dos siembras
 * de la misma versión producen la misma tienda.
 */
export const makeRandom = (seed: number): (() => number) => {
  let state = seed;
  return (): number => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
};

/** Un entero entre `min` y `max`, ambos incluidos. */
export const pickInt = (
  random: () => number,
  min: number,
  max: number,
): number => min + Math.floor(random() * (max - min + 1));

/** Un elemento cualquiera de la lista. */
export const pickOne = <T>(random: () => number, list: T[]): T =>
  list[Math.floor(random() * list.length)];

/** Falla ruidosamente si una mutación no devolvió el uuid que se esperaba. */
export const requireUuid = (
  result: { uuid?: string; message?: string },
  what: string,
): string => {
  if (!result.uuid) {
    throw new Error(
      `${what} no devolvió uuid. Respuesta: ${result.message ?? 'sin mensaje'}`,
    );
  }
  return result.uuid;
};
