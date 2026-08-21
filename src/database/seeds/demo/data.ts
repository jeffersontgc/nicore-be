/**
 * La tienda de demostración, escrita como una tienda de verdad.
 *
 * Todo lo que la identifica vive acá y no repartido por los sembradores: el
 * sembrador de ventas necesita saber quiénes son los vendedores, el de
 * comisiones necesita los mismos, y el de reinicio necesita saber qué borrar. Con
 * los nombres copiados en tres archivos, cambiar un correo rompe dos de ellos.
 *
 * **Es una ferretería de barrio en Managua**, no una cadena. La escala importa:
 * tres personas, una sucursal, dos cajas, unos cuarenta productos y un mes de
 * operación. Un catálogo de mil artículos y ocho sucursales se ve impresionante
 * en una demostración y no se parece a ningún cliente.
 */

export const DEMO = {
  /** Con esto se reconoce la tienda demo para reutilizarla o borrarla. */
  ownerEmail: 'dueno@ferreteriaelyunque.test',
  ownerPassword: 'Demo123456!',

  storeName: 'Ferretería El Yunque',
  legalName: 'Ferretería El Yunque, S.A.',
  taxId: 'J0310000123456',
  phone: '22661234',
  address: 'Pista Juan Pablo II, contiguo a la gasolinera, Managua',
  branchName: 'Casa matriz',

  /** `HARDWARE`. El catálogo y la historia son de ferretería. */
  businessTypeCode: 'HARDWARE',
  planCode: 'FULL',
  currencyCode: 'NIO',
  timezone: 'America/Managua',

  /** Cuántos días de operación se siembran hacia atrás. */
  historyDays: 30,

  /** Semilla del generador: dos siembras iguales dan la misma tienda. */
  seed: 20260820,
} as const;

/** Las cajas del mostrador. Dos, para que un turno no tape al otro. */
export const REGISTERS = [
  { code: 'CAJA-1', name: 'Caja del mostrador' },
  { code: 'CAJA-2', name: 'Caja de la bodega' },
] as const;

/**
 * Los métodos de pago.
 *
 * `allowsChange` solo en efectivo: dar cambio de una transferencia no es dar
 * cambio, es devolver plata que no entró a la gaveta.
 */
export const PAYMENT_METHODS = [
  {
    code: 'EFECTIVO',
    name: 'Efectivo',
    type: 'CASH',
    allowsChange: true,
    requiresReference: false,
  },
  {
    code: 'TARJETA',
    name: 'Tarjeta',
    type: 'CARD',
    allowsChange: false,
    requiresReference: true,
  },
  {
    code: 'TRANSFER',
    name: 'Transferencia',
    type: 'BANK_TRANSFER',
    allowsChange: false,
    requiresReference: true,
  },
] as const;

/**
 * El personal.
 *
 * Cada uno con un hueco a propósito, porque una tienda de demostración sin
 * problemas no enseña nada: las pantallas de personal y comisiones existen
 * justamente para señalar lo que falta.
 *
 * - **Ana** está completa: contrato indefinido, sueldo, viático, horario, plan de
 *   comisión. Es la vendedora estrella.
 * - **Bayardo** tiene contrato por vencer en doce días. Es el aviso de renovación.
 * - **Carla** entró hace poco: **sin contrato registrado**. Es el aviso de que
 *   alguien trabaja sin papel.
 * - **Dionisio** ya no trabaja. Comprueba que el expediente y sus ventas se
 *   quedan.
 */
export const STAFF = [
  {
    key: 'ana',
    firstname: 'Ana',
    lastname: 'Rugama',
    email: 'ana@ferreteriaelyunque.test',
    password: 'Vende123456!',
    code: 'EMP-001',
    identityDocument: '001-120490-1001A',
    phone: '88110001',
    birthDate: '1990-04-12',
    hiredDaysAgo: 900,
    position: 'Vendedor de mostrador',
    /** Con cuenta en el sistema: vende y cobra en su propia caja. */
    hasAccess: true,
    contract: 'PERMANENT' as const,
    salary: 12000,
    allowance: 1500,
    commissionPlan: 'MOSTRADOR',
    address: 'Barrio Monseñor Lezcano, de la iglesia dos cuadras al sur',
    emergencyContactName: 'María Rugama',
    emergencyContactPhone: '88110011',
  },
  {
    key: 'bayardo',
    firstname: 'Bayardo',
    lastname: 'Solís',
    email: 'bayardo@ferreteriaelyunque.test',
    password: 'Vende123456!',
    code: 'EMP-002',
    identityDocument: '001-230288-2002B',
    phone: '88110002',
    birthDate: '1988-02-23',
    hiredDaysAgo: 520,
    position: 'Vendedor de mostrador',
    hasAccess: true,
    /** Vence en doce días: dentro de la ventana de aviso de treinta. */
    contract: 'FIXED_TERM' as const,
    contractEndsInDays: 12,
    salary: 9000,
    allowance: 0,
    commissionPlan: 'MOSTRADOR',
  },
  {
    key: 'carla',
    firstname: 'Carla',
    lastname: 'Mendoza',
    email: 'carla@ferreteriaelyunque.test',
    password: 'Vende123456!',
    code: 'EMP-003',
    identityDocument: null,
    phone: '88110003',
    birthDate: null,
    hiredDaysAgo: 40,
    position: 'Bodeguero',
    /** Sin cuenta: recibe mercadería, no vende. */
    hasAccess: false,
    contract: null,
    salary: 8000,
    allowance: 0,
    /** Sin plan: si vendiera, no comisionaría. Es el segundo aviso. */
    commissionPlan: null,
  },
  {
    key: 'dionisio',
    firstname: 'Dionisio',
    lastname: 'Pavón',
    email: 'dionisio@ferreteriaelyunque.test',
    password: 'Vende123456!',
    code: 'EMP-004',
    identityDocument: null,
    phone: '88110004',
    birthDate: null,
    hiredDaysAgo: 1200,
    position: 'Vendedor de mostrador',
    hasAccess: true,
    contract: 'PERMANENT' as const,
    salary: 9500,
    allowance: 0,
    commissionPlan: 'MOSTRADOR',
    /** Renunció. Terminarlo le quita el acceso al sistema. */
    terminatedDaysAgo: 6,
  },
] as const;

export const DEPARTMENTS = [
  { name: 'Ventas', description: 'Mostrador y atención al cliente' },
  { name: 'Bodega', description: 'Recepción, despacho y conteos' },
] as const;

export const POSITIONS = [
  {
    name: 'Vendedor de mostrador',
    department: 'Ventas',
    description: 'Atiende, cotiza y cobra',
  },
  {
    name: 'Bodeguero',
    department: 'Bodega',
    description: 'Recibe, ordena y despacha',
  },
] as const;

export const LEAVE_TYPES = [
  {
    name: 'Vacaciones',
    description: 'Descanso anual',
    isPaid: true,
    requiresApproval: true,
  },
  {
    name: 'Enfermedad',
    description: 'Con constancia médica',
    isPaid: true,
    requiresApproval: false,
  },
  {
    name: 'Permiso sin goce',
    description: 'Días no pagados',
    isPaid: false,
    requiresApproval: true,
  },
] as const;

/**
 * El catálogo.
 *
 * Precios de ferretería nicaragüense, con margen de verdad: entre el treinta y
 * el cincuenta por ciento. Con márgenes inventados el estado de resultados sale
 * bonito y no enseña nada.
 */
export const CATEGORIES = [
  { code: 'HERR', name: 'Herramienta manual' },
  { code: 'ELEC', name: 'Material eléctrico' },
  { code: 'PINT', name: 'Pinturas y solventes' },
  { code: 'PLOM', name: 'Plomería' },
  { code: 'FIJA', name: 'Tornillería y fijación' },
  { code: 'CONS', name: 'Material de construcción' },
] as const;

export const BRANDS = [
  { code: 'TRUP', name: 'Truper' },
  { code: 'STAN', name: 'Stanley' },
  { code: 'SHER', name: 'Sherwin Williams' },
  { code: 'CEMX', name: 'Cemex' },
  { code: 'GENE', name: 'Genérico' },
] as const;

export const UNITS = [
  { code: 'UND', name: 'Unidad', abbreviation: 'und', decimalAllowed: false },
  { code: 'LB', name: 'Libra', abbreviation: 'lb', decimalAllowed: true },
  { code: 'GAL', name: 'Galón', abbreviation: 'gal', decimalAllowed: true },
  { code: 'MTR', name: 'Metro', abbreviation: 'm', decimalAllowed: true },
  { code: 'SAC', name: 'Saco', abbreviation: 'saco', decimalAllowed: false },
] as const;

/** `cost` es lo que cuesta traerlo; `price`, lo que se cobra en el mostrador. */
// Una línea por producto a propósito: es una tabla y se lee como tabla. Con el
// formato automático son nueve líneas por artículo y trescientas cuarenta en
// total, donde ya no se ve de un vistazo que el margen sea razonable.
// prettier-ignore
export const PRODUCTS = [
  { sku: 'HERR-MART-16', name: 'Martillo de uña 16 oz', category: 'HERR', brand: 'TRUP', unit: 'UND', cost: 185, price: 320, stock: 24, barcode: '7501206500011' },
  { sku: 'HERR-DEST-JG', name: 'Juego de desatornilladores 6 piezas', category: 'HERR', brand: 'STAN', unit: 'UND', cost: 320, price: 545, stock: 12, barcode: '7501206500028' },
  { sku: 'HERR-ALIC-8', name: 'Alicate universal 8"', category: 'HERR', brand: 'TRUP', unit: 'UND', cost: 240, price: 410, stock: 18, barcode: '7501206500035' },
  { sku: 'HERR-CINT-5', name: 'Cinta métrica 5 m', category: 'HERR', brand: 'TRUP', unit: 'UND', cost: 95, price: 175, stock: 30, barcode: '7501206500042' },
  { sku: 'HERR-SERR-20', name: 'Serrucho 20"', category: 'HERR', brand: 'STAN', unit: 'UND', cost: 280, price: 480, stock: 8, barcode: '7501206500059' },
  { sku: 'HERR-LLAV-JG', name: 'Juego de llaves mixtas 8 piezas', category: 'HERR', brand: 'TRUP', unit: 'UND', cost: 560, price: 940, stock: 6, barcode: '7501206500066' },
  { sku: 'ELEC-CABL-12', name: 'Cable THHN #12', category: 'ELEC', brand: 'GENE', unit: 'MTR', cost: 22, price: 38, stock: 400, barcode: '7501206500073' },
  { sku: 'ELEC-CABL-14', name: 'Cable THHN #14', category: 'ELEC', brand: 'GENE', unit: 'MTR', cost: 16, price: 28, stock: 500, barcode: '7501206500080' },
  { sku: 'ELEC-TOMA-DP', name: 'Tomacorriente doble polarizado', category: 'ELEC', brand: 'GENE', unit: 'UND', cost: 48, price: 89, stock: 60, barcode: '7501206500097' },
  { sku: 'ELEC-APAG-SC', name: 'Apagador sencillo', category: 'ELEC', brand: 'GENE', unit: 'UND', cost: 32, price: 62, stock: 75, barcode: '7501206500103' },
  { sku: 'ELEC-FOCO-LED9', name: 'Foco LED 9 W luz blanca', category: 'ELEC', brand: 'GENE', unit: 'UND', cost: 58, price: 105, stock: 90, barcode: '7501206500110' },
  { sku: 'ELEC-CAJA-OCT', name: 'Caja octagonal metálica', category: 'ELEC', brand: 'GENE', unit: 'UND', cost: 26, price: 48, stock: 120, barcode: '7501206500127' },
  { sku: 'ELEC-BREK-20', name: 'Breaker 20 A empotrable', category: 'ELEC', brand: 'GENE', unit: 'UND', cost: 175, price: 295, stock: 22, barcode: '7501206500134' },
  { sku: 'PINT-ACRI-BLA', name: 'Pintura acrílica blanca', category: 'PINT', brand: 'SHER', unit: 'GAL', cost: 620, price: 995, stock: 20, barcode: '7501206500141' },
  { sku: 'PINT-ACRI-AZU', name: 'Pintura acrílica azul cielo', category: 'PINT', brand: 'SHER', unit: 'GAL', cost: 665, price: 1060, stock: 10, barcode: '7501206500158' },
  { sku: 'PINT-ANTI-ROJ', name: 'Anticorrosivo rojo óxido', category: 'PINT', brand: 'SHER', unit: 'GAL', cost: 710, price: 1150, stock: 8, barcode: '7501206500165' },
  { sku: 'PINT-THIN-GAL', name: 'Thinner corriente', category: 'PINT', brand: 'GENE', unit: 'GAL', cost: 195, price: 330, stock: 24, barcode: '7501206500172' },
  { sku: 'PINT-BROC-3', name: 'Brocha de 3"', category: 'PINT', brand: 'GENE', unit: 'UND', cost: 42, price: 82, stock: 45, barcode: '7501206500189' },
  { sku: 'PINT-RODI-9', name: 'Rodillo de 9" con mango', category: 'PINT', brand: 'GENE', unit: 'UND', cost: 88, price: 155, stock: 28, barcode: '7501206500196' },
  { sku: 'PLOM-TUBO-PVC12', name: 'Tubo PVC 1/2" x 6 m', category: 'PLOM', brand: 'GENE', unit: 'UND', cost: 135, price: 225, stock: 40, barcode: '7501206500202' },
  { sku: 'PLOM-CODO-PVC12', name: 'Codo PVC 1/2" 90°', category: 'PLOM', brand: 'GENE', unit: 'UND', cost: 8, price: 16, stock: 200, barcode: '7501206500219' },
  { sku: 'PLOM-LLAV-CHOR', name: 'Llave de chorro cromada', category: 'PLOM', brand: 'GENE', unit: 'UND', cost: 165, price: 285, stock: 26, barcode: '7501206500226' },
  { sku: 'PLOM-PEGA-PVC', name: 'Pegamento para PVC 1/4', category: 'PLOM', brand: 'GENE', unit: 'UND', cost: 95, price: 170, stock: 35, barcode: '7501206500233' },
  { sku: 'PLOM-TEFL-CIN', name: 'Cinta teflón', category: 'PLOM', brand: 'GENE', unit: 'UND', cost: 12, price: 25, stock: 150, barcode: '7501206500240' },
  { sku: 'FIJA-TORN-1', name: 'Tornillo para madera 1"', category: 'FIJA', brand: 'GENE', unit: 'LB', cost: 45, price: 82, stock: 80, barcode: '7501206500257' },
  { sku: 'FIJA-TORN-2', name: 'Tornillo para madera 2"', category: 'FIJA', brand: 'GENE', unit: 'LB', cost: 42, price: 78, stock: 95, barcode: '7501206500264' },
  { sku: 'FIJA-CLAV-25', name: 'Clavo de 2 1/2"', category: 'FIJA', brand: 'GENE', unit: 'LB', cost: 28, price: 52, stock: 140, barcode: '7501206500271' },
  { sku: 'FIJA-ANCL-38', name: 'Anclaje de expansión 3/8"', category: 'FIJA', brand: 'GENE', unit: 'UND', cost: 18, price: 35, stock: 180, barcode: '7501206500288' },
  { sku: 'CONS-CEME-42', name: 'Cemento gris 42.5 kg', category: 'CONS', brand: 'CEMX', unit: 'SAC', cost: 340, price: 445, stock: 60, barcode: '7501206500295' },
  { sku: 'CONS-AREN-M3', name: 'Arena de río', category: 'CONS', brand: 'GENE', unit: 'MTR', cost: 620, price: 880, stock: 15, barcode: '7501206500301' },
  { sku: 'CONS-BLOQ-6', name: 'Bloque de concreto 6"', category: 'CONS', brand: 'GENE', unit: 'UND', cost: 22, price: 34, stock: 350, barcode: '7501206500318' },
  { sku: 'CONS-VARI-38', name: 'Varilla corrugada 3/8" x 6 m', category: 'CONS', brand: 'GENE', unit: 'UND', cost: 265, price: 385, stock: 70, barcode: '7501206500325' },
  { sku: 'CONS-ALAM-REC', name: 'Alambre de amarre', category: 'CONS', brand: 'GENE', unit: 'LB', cost: 32, price: 58, stock: 110, barcode: '7501206500332' },
  { sku: 'CONS-ZINC-10', name: 'Lámina de zinc calibre 26 x 10 pies', category: 'CONS', brand: 'GENE', unit: 'UND', cost: 480, price: 690, stock: 34, barcode: '7501206500349' },
] as const;

/**
 * Los clientes.
 *
 * Dos con crédito y dos sin él, y de los dos con crédito uno se atrasa. La
 * cartera de una ferretería es así: el maestro de obra fía y paga cuando le
 * pagan, y el que llega de paso paga de contado.
 */
export const CUSTOMERS = [
  {
    key: 'roberto',
    type: 'PERSON' as const,
    firstname: 'Roberto',
    lastname: 'Cuadra',
    identityDocument: '001-150580-1005C',
    phone: '86550001',
    creditEnabled: true,
    creditLimit: 40000,
    address: 'Reparto Schick, casa 34, Managua',
    city: 'Managua',
  },
  {
    key: 'constructora',
    type: 'BUSINESS' as const,
    businessName: 'Constructora Los Robles S.A.',
    taxId: 'J0310000765432',
    phone: '22778899',
    email: 'compras@losrobles.test',
    creditEnabled: true,
    creditLimit: 120000,
    address: 'Km 9 Carretera Masaya, Managua',
    city: 'Managua',
  },
  {
    key: 'maria',
    type: 'PERSON' as const,
    firstname: 'María',
    lastname: 'Zeledón',
    phone: '86550003',
    creditEnabled: false,
    creditLimit: 0,
    address: 'Barrio Larreynaga, Managua',
    city: 'Managua',
  },
  {
    key: 'taller',
    type: 'BUSINESS' as const,
    businessName: 'Taller Mecánico El Pistón',
    phone: '86550004',
    creditEnabled: false,
    creditLimit: 0,
    address: 'Mercado Iván Montenegro, Managua',
    city: 'Managua',
  },
] as const;

export const SUPPLIERS = [
  {
    key: 'ferrodistribuidora',
    type: 'BUSINESS' as const,
    businessName: 'Ferrodistribuidora del Norte S.A.',
    code: 'PROV-001',
    taxId: 'J0310000111222',
    email: 'ventas@ferrodistribuidora.test',
    phone: '22334455',
    paymentTermsDays: 30,
    creditLimit: 200000,
  },
  {
    key: 'electrosuministros',
    type: 'BUSINESS' as const,
    businessName: 'Electrosuministros de Nicaragua',
    code: 'PROV-002',
    taxId: 'J0310000333444',
    email: 'pedidos@electrosuministros.test',
    phone: '22556677',
    paymentTermsDays: 15,
    creditLimit: 120000,
  },
  {
    key: 'donpedro',
    type: 'PERSON' as const,
    firstname: 'Pedro',
    lastname: 'Membreño',
    code: 'PROV-003',
    phone: '87990011',
    /** De contado: es el que trae arena y bloque en camión. */
    paymentTermsDays: 0,
    creditLimit: 0,
  },
] as const;

/** Las categorías de gasto de una ferretería. */
export const EXPENSE_CATEGORIES = [
  { name: 'Alquiler del local' },
  { name: 'Energía eléctrica' },
  { name: 'Agua' },
  { name: 'Internet y teléfono' },
  { name: 'Transporte y combustible' },
  { name: 'Papelería y limpieza' },
  { name: 'Mantenimiento' },
] as const;
