/**
 * Layout del anexo «Crédito Fiscal IVA» según la plantilla oficial
 * (docs/dgi-plantillas/credito-fiscal-iva.xlsx). Versionado en código: si la
 * DGI publica otro, se cambia aquí y se sube `version`.
 */
export const VAT_CREDIT_ANNEX_LAYOUT = {
  version: 'DGI-2015',
  sheetName: 'CREDITO FISCAL IVA',
  /** Encabezados literales de la fila 1, columnas A-H. */
  headers: [
    'Numero RUC',
    'Nombre y Apellido o Razon Social',
    'Numero Documento',
    'Descripcion del Pago',
    'Fecha de Emision de Documento',
    'Ingreso sin IVA',
    'Monto IVA Trasladado',
    'Codigo Renglon',
  ],
  dateFormat: 'dd/mm/yyyy',
  amountFormat: '0.00',
  flaggedRowColor: 'FFFFF2CC',
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;
