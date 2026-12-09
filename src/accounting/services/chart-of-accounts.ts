import {
  AccountingAccountType as Type,
  AccountingNormalBalance as Balance,
} from '../../utils/enums';

/**
 * El plan de cuentas con el que arranca una tienda.
 *
 * Es un plan de comercio pequeño, no un catálogo fiscal completo: veintinueve
 * cuentas que cubren lo que un POS genera de verdad —vender, cobrar, comprar,
 * pagar, fiar y arquear la caja— y nada más. Un plan de doscientas cuentas
 * vacías no hace la contabilidad más correcta, hace el mayor ilegible.
 *
 * **La codificación es la de siempre en Nicaragua**: un dígito para el grupo
 * (1 activo, 2 pasivo, 3 patrimonio, 4 ingresos, 5 costos y gastos), dos para
 * el rubro y cuatro para la cuenta de movimiento. Se eligió porque es la que
 * cualquier contador de la zona lee sin preguntar.
 *
 * **Las cuentas de control no reciben movimientos.** `isControlAccount` marca
 * los totalizadores (1, 11, 2…) y `allowManualEntries` en falso impide que
 * alguien asiente contra ellas: un cargo directo a "ACTIVO" deja el mayor sin
 * saber en qué activo entró la plata.
 *
 * **`isSystem` no se puede borrar ni renombrar el código.** Son las cuentas a
 * las que apunta el motor de asientos; si alguien borrara "Ventas", la próxima
 * venta no tendría dónde contabilizarse. El nombre sí se puede cambiar.
 */
export interface SeedAccount {
  code: string;
  name: string;
  type: Type;
  balance: Balance;
  /** El código de la cuenta madre. `null` para los grupos. */
  parent: string | null;
  isControl: boolean;
  description: string;
}

const control = (
  code: string,
  name: string,
  type: Type,
  balance: Balance,
  parent: string | null,
  description: string,
): SeedAccount => ({
  code,
  name,
  type,
  balance,
  parent,
  isControl: true,
  description,
});

const leaf = (
  code: string,
  name: string,
  type: Type,
  balance: Balance,
  parent: string,
  description: string,
): SeedAccount => ({
  code,
  name,
  type,
  balance,
  parent,
  isControl: false,
  description,
});

export const CHART: SeedAccount[] = [
  // ─── 1 Activo ─────────────────────────────────────────────────────────────
  control(
    '1',
    'ACTIVO',
    Type.ASSET,
    Balance.DEBIT,
    null,
    'Lo que la tienda tiene y lo que le deben.',
  ),
  control(
    '11',
    'Activo corriente',
    Type.ASSET,
    Balance.DEBIT,
    '1',
    'Lo que se convierte en plata dentro del año.',
  ),
  leaf(
    '1101',
    'Caja',
    Type.ASSET,
    Balance.DEBIT,
    '11',
    'El efectivo de la gaveta. Se mueve con cada venta de contado y con cada arqueo.',
  ),
  leaf(
    '1102',
    'Bancos',
    Type.ASSET,
    Balance.DEBIT,
    '11',
    'Las cuentas bancarias. Recibe las ventas con tarjeta y transferencia.',
  ),
  leaf(
    '1103',
    'Cuentas por cobrar clientes',
    Type.ASSET,
    Balance.DEBIT,
    '11',
    'El fiado. Debe cuadrar con el saldo de la cartera.',
  ),
  leaf(
    '1104',
    'Inventario de mercadería',
    Type.ASSET,
    Balance.DEBIT,
    '11',
    'La mercadería al costo. Sube con las compras y baja con el costo de venta.',
  ),
  leaf(
    '1105',
    'IVA acreditable',
    Type.ASSET,
    Balance.DEBIT,
    '11',
    'El impuesto pagado en compras y gastos, que se resta del que se cobró.',
  ),
  leaf(
    '1106',
    'Anticipos y retenciones de IR',
    Type.ASSET,
    Balance.DEBIT,
    '11',
    'Lo que retuvieron a la tienda y se acredita al anticipo de IR o al PMD.',
  ),
  leaf(
    '1109',
    'Partidas por clasificar',
    Type.ASSET,
    Balance.DEBIT,
    '11',
    'Entradas y salidas de gaveta sin motivo registrado. Es una cuenta de paso: lo que caiga aquí hay que reclasificarlo con un asiento manual.',
  ),
  control(
    '12',
    'Activo no corriente',
    Type.ASSET,
    Balance.DEBIT,
    '1',
    'Lo que se queda en el negocio.',
  ),
  leaf(
    '1201',
    'Mobiliario y equipo',
    Type.ASSET,
    Balance.DEBIT,
    '12',
    'Estantes, vitrinas, computadoras. Se registra a mano.',
  ),
  leaf(
    '1202',
    'Depreciación acumulada',
    Type.ASSET,
    Balance.CREDIT,
    '12',
    'Lo que ya se gastó del equipo. Resta del activo; se asienta a mano.',
  ),

  // ─── 2 Pasivo ─────────────────────────────────────────────────────────────
  control(
    '2',
    'PASIVO',
    Type.LIABILITY,
    Balance.CREDIT,
    null,
    'Lo que la tienda debe.',
  ),
  control(
    '21',
    'Pasivo corriente',
    Type.LIABILITY,
    Balance.CREDIT,
    '2',
    'Lo que hay que pagar dentro del año.',
  ),
  leaf(
    '2101',
    'Cuentas por pagar proveedores',
    Type.LIABILITY,
    Balance.CREDIT,
    '21',
    'Las facturas de compra sin pagar. Debe cuadrar con el estado de cuenta del proveedor.',
  ),
  leaf(
    '2102',
    'Gastos por pagar',
    Type.LIABILITY,
    Balance.CREDIT,
    '21',
    'Los gastos aprobados que todavía no se pagaron.',
  ),
  leaf(
    '2103',
    'IVA por pagar',
    Type.LIABILITY,
    Balance.CREDIT,
    '21',
    'El impuesto cobrado en las ventas, que se le debe al fisco.',
  ),
  leaf(
    '2104',
    'Retenciones por pagar',
    Type.LIABILITY,
    Balance.CREDIT,
    '21',
    'Lo retenido a proveedores. Lo asienta el motor desde las constancias de retención.',
  ),
  leaf(
    '2105',
    'Comisiones por pagar',
    Type.LIABILITY,
    Balance.CREDIT,
    '21',
    'Las comisiones devengadas y no pagadas a los vendedores.',
  ),
  leaf(
    '2106',
    'Sueldos por pagar',
    Type.LIABILITY,
    Balance.CREDIT,
    '21',
    'La nómina devengada y no pagada.',
  ),

  // ─── 3 Patrimonio ─────────────────────────────────────────────────────────
  control(
    '3',
    'PATRIMONIO',
    Type.EQUITY,
    Balance.CREDIT,
    null,
    'Lo que queda para el dueño.',
  ),
  leaf(
    '3101',
    'Capital',
    Type.EQUITY,
    Balance.CREDIT,
    '3',
    'Lo que el dueño puso. Se asienta a mano.',
  ),
  leaf(
    '3102',
    'Utilidades acumuladas',
    Type.EQUITY,
    Balance.CREDIT,
    '3',
    'El resultado de los años anteriores.',
  ),
  leaf(
    '3103',
    'Resultado del período',
    Type.EQUITY,
    Balance.CREDIT,
    '3',
    'La utilidad o pérdida del período en curso. La calcula el cierre.',
  ),

  // ─── 4 Ingresos ───────────────────────────────────────────────────────────
  control(
    '4',
    'INGRESOS',
    Type.REVENUE,
    Balance.CREDIT,
    null,
    'Lo que entra por vender.',
  ),
  leaf(
    '4101',
    'Ventas',
    Type.REVENUE,
    Balance.CREDIT,
    '4',
    'Las ventas sin impuesto y ya con el descuento aplicado.',
  ),
  leaf(
    '4102',
    'Devoluciones sobre ventas',
    Type.REVENUE,
    Balance.DEBIT,
    '4',
    'Lo que se devolvió. Resta de las ventas.',
  ),
  leaf(
    '4103',
    'Sobrantes de caja',
    Type.REVENUE,
    Balance.CREDIT,
    '4',
    'Cuando el arqueo cierra con más plata de la esperada.',
  ),
  leaf(
    '4104',
    'Otros ingresos',
    Type.REVENUE,
    Balance.CREDIT,
    '4',
    'Lo que entra sin ser una venta. Se asienta a mano.',
  ),

  // ─── 5 Costos y gastos ────────────────────────────────────────────────────
  control(
    '5',
    'COSTOS Y GASTOS',
    Type.EXPENSE,
    Balance.DEBIT,
    null,
    'Lo que cuesta vender y operar.',
  ),
  control(
    '51',
    'Costo de ventas',
    Type.EXPENSE,
    Balance.DEBIT,
    '5',
    'Lo que costó la mercadería que salió.',
  ),
  leaf(
    '5101',
    'Costo de venta',
    Type.EXPENSE,
    Balance.DEBIT,
    '51',
    'El costo de lo vendido, tomado del costo con el que entró cada artículo.',
  ),
  leaf(
    '5102',
    'Merma y ajustes de inventario',
    Type.EXPENSE,
    Balance.DEBIT,
    '51',
    'Lo que se rompió, se venció o no apareció en el conteo.',
  ),
  control(
    '52',
    'Gastos de operación',
    Type.EXPENSE,
    Balance.DEBIT,
    '5',
    'Lo que cuesta tener la tienda abierta.',
  ),
  leaf(
    '5201',
    'Gastos de operación',
    Type.EXPENSE,
    Balance.DEBIT,
    '52',
    'El destino por omisión de los gastos que no tienen cuenta propia asignada.',
  ),
  leaf(
    '5202',
    'Sueldos y salarios',
    Type.EXPENSE,
    Balance.DEBIT,
    '52',
    'La nómina.',
  ),
  leaf(
    '5203',
    'Comisiones de ventas',
    Type.EXPENSE,
    Balance.DEBIT,
    '52',
    'Lo que se les paga a los vendedores por vender.',
  ),
  leaf(
    '5204',
    'Faltantes de caja',
    Type.EXPENSE,
    Balance.DEBIT,
    '52',
    'Cuando el arqueo cierra con menos plata de la esperada.',
  ),
  leaf(
    '5299',
    'Otros gastos',
    Type.EXPENSE,
    Balance.DEBIT,
    '52',
    'Lo que no cabe en ninguna otra. Se asienta a mano.',
  ),
];

/**
 * Los diarios.
 *
 * Separar el libro por diarios no es burocracia: cuando el balance no cuadra,
 * la primera pregunta es "¿de dónde salió esto?", y un diario por origen la
 * contesta sin leer asiento por asiento.
 */
export interface SeedJournal {
  code: string;
  name: string;
  description: string;
}

export const JOURNALS: SeedJournal[] = [
  {
    code: 'VEN',
    name: 'Ventas',
    description: 'Ventas, devoluciones y su costo.',
  },
  {
    code: 'COM',
    name: 'Compras',
    description: 'Facturas de compra y sus pagos.',
  },
  { code: 'GAS', name: 'Gastos', description: 'Gastos y sus pagos.' },
  {
    code: 'CAJ',
    name: 'Caja y bancos',
    description:
      'Abonos, entradas y salidas de gaveta, y el resultado del arqueo.',
  },
  {
    code: 'INV',
    name: 'Inventario',
    description: 'Ajustes por conteo, merma y vencimiento.',
  },
  {
    code: 'NOM',
    name: 'Nómina y comisiones',
    description: 'Comisiones devengadas y su pago.',
  },
  {
    code: 'MAN',
    name: 'Asientos manuales',
    description:
      'Lo que el motor no sabe: depreciación, capital, reclasificaciones.',
  },
  {
    code: 'CIE',
    name: 'Cierre',
    description: 'El asiento que lleva el resultado del período al patrimonio.',
  },
];

/**
 * Los códigos de enlace: el contrato entre la operación y el libro.
 *
 * El motor de asientos **nunca menciona un código de cuenta**. Pide
 * `SALES_REVENUE` y la tabla `accounting_account_mappings` dice a qué cuenta
 * va. Así una tienda puede renumerar su plan —o mandar las ventas a tres
 * cuentas distintas por sucursal, más adelante— sin tocar una línea del motor.
 * Con los códigos incrustados en el código fuente, cambiar el plan de cuentas
 * obligaría a un despliegue.
 */
export const MAPPINGS: Array<{
  code: string;
  account: string;
  description: string;
}> = [
  {
    code: 'CASH',
    account: '1101',
    description: 'Dónde entra y de dónde sale el efectivo.',
  },
  {
    code: 'BANK',
    account: '1102',
    description: 'Dónde entran las tarjetas y las transferencias.',
  },
  {
    code: 'ACCOUNTS_RECEIVABLE',
    account: '1103',
    description: 'El fiado de los clientes.',
  },
  {
    code: 'INVENTORY',
    account: '1104',
    description: 'La mercadería al costo.',
  },
  {
    code: 'VAT_RECEIVABLE',
    account: '1105',
    description: 'El impuesto pagado en compras y gastos.',
  },
  {
    code: 'IR_ADVANCE',
    account: '1106',
    description: 'Lo que le retuvieron a la tienda, acreditable contra el IR.',
  },
  {
    code: 'UNCLASSIFIED',
    account: '1109',
    description: 'Las entradas y salidas de gaveta sin motivo.',
  },
  {
    code: 'ACCOUNTS_PAYABLE',
    account: '2101',
    description: 'Lo que se le debe a los proveedores.',
  },
  {
    code: 'EXPENSES_PAYABLE',
    account: '2102',
    description: 'Los gastos aprobados sin pagar.',
  },
  {
    code: 'VAT_PAYABLE',
    account: '2103',
    description: 'El impuesto cobrado en las ventas.',
  },
  {
    code: 'IR_WITHHOLDING_PAYABLE',
    account: '2104',
    description: 'Lo retenido a proveedores, que se paga a la DGI.',
  },
  {
    code: 'COMMISSIONS_PAYABLE',
    account: '2105',
    description: 'Las comisiones devengadas sin pagar.',
  },
  {
    code: 'RETAINED_EARNINGS',
    account: '3102',
    description: 'El resultado de los períodos cerrados.',
  },
  {
    code: 'PERIOD_RESULT',
    account: '3103',
    description: 'La utilidad o pérdida del período en curso.',
  },
  {
    code: 'SALES_REVENUE',
    account: '4101',
    description: 'Las ventas sin impuesto.',
  },
  {
    code: 'SALES_RETURNS',
    account: '4102',
    description: 'Lo devuelto por los clientes.',
  },
  {
    code: 'CASH_OVERAGE',
    account: '4103',
    description: 'El sobrante del arqueo.',
  },
  {
    code: 'COST_OF_GOODS',
    account: '5101',
    description: 'El costo de lo vendido.',
  },
  {
    code: 'INVENTORY_ADJUSTMENT',
    account: '5102',
    description: 'La merma y el ajuste por conteo.',
  },
  {
    code: 'OPERATING_EXPENSES',
    account: '5201',
    description: 'El destino por omisión de un gasto.',
  },
  {
    code: 'COMMISSION_EXPENSE',
    account: '5203',
    description: 'El gasto por comisiones de venta.',
  },
  {
    code: 'CASH_SHORTAGE',
    account: '5204',
    description: 'El faltante del arqueo.',
  },
];
