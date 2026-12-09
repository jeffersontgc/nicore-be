import { registerEnumType } from '@nestjs/graphql';

// ─── Enums del dominio (generados desde mystoresystem.sql) ──────────────────

export enum UserStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  SUSPENDED = 'SUSPENDED',
  PENDING = 'PENDING',
}

/**
 * La disposición del punto de venta que eligió la tienda.
 *
 * Todas hacen exactamente lo mismo —buscar, agregar, descontar, pausar, fiar y
 * cobrar—; lo que cambia es dónde está cada cosa y cuántos toques cuesta. Ver
 * post-webapp/docs/pos-templates.md.
 *
 * Los nombres son los que se guardan en la base, así que no se renombran: una
 * tienda que eligió `template_3` tiene ese texto escrito en su fila.
 *
 * Los miembros van en minúscula —contra la costumbre del resto de este
 * archivo— porque **GraphQL expone la clave del enum, no su valor**: con
 * `TEMPLATE_3 = 'template_3'` la API hablaría `TEMPLATE_3` y la base
 * `template_3`, dos vocabularios para lo mismo. Igualarlos evita traducir en
 * cada capa y que un día se traduzca mal.
 */
export enum PosTemplate {
  /** La de siempre: rejilla con retratos y carrito a la derecha. */
  default_template = 'default_template',
  /** Lista densa con el buscador arriba. Para catálogos largos. */
  template_1 = 'template_1',
  /** Teclado numérico y códigos. Para lector y mostrador. */
  template_2 = 'template_2',
  /** El carrito primero, grande y a la izquierda. Para pedidos largos. */
  template_3 = 'template_3',
  /** Una columna con el carrito abajo. Para tablet vertical. */
  template_4 = 'template_4',
  /** Favoritos fijos y cobro de un toque. Para pulpería. */
  template_5 = 'template_5',
}

export enum UserTenantStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  INVITED = 'INVITED',
  SUSPENDED = 'SUSPENDED',
}

export enum StoreStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  SUSPENDED = 'SUSPENDED',
}

/**
 * Régimen del contribuyente ante la DGI. Ver docs/taxes.md.
 *
 * Los valores van en español porque son términos legales sin traducción fiel
 * (excepción a "identificadores en inglés").
 */
export enum FiscalRegime {
  GENERAL = 'GENERAL',
  CUOTA_FIJA = 'CUOTA_FIJA',
}

/** Persona natural o jurídica, según la DGI. */
export enum TaxpayerPersonType {
  NATURAL = 'NATURAL',
  JURIDICA = 'JURIDICA',
}

/** Categoría de contribuyente; define la tasa del pago mínimo definitivo. */
export enum TaxpayerSize {
  GRANDE = 'GRANDE',
  PRINCIPAL = 'PRINCIPAL',
  RESTO = 'RESTO',
}

/** Si la liquidación mensual de IVA/PMD se puede calcular para la tienda. */
export enum FiscalReturnAvailability {
  AVAILABLE = 'AVAILABLE',
  MISSING_FISCAL_REGIME = 'MISSING_FISCAL_REGIME',
  NOT_GENERAL_REGIME = 'NOT_GENERAL_REGIME',
}

/** Motivo de la exención del PMD. */
export enum PmdExemptReason {
  NEW_BUSINESS = 'NEW_BUSINESS',
}

/**
 * Tipo de un impuesto del catálogo. `GRAVADO` lleva tasa > 0; el resto va con
 * tasa 0 pero se reporta aparte (exento, exonerado, exportación a 0 %).
 */
export enum TaxClassification {
  GRAVADO = 'GRAVADO',
  EXENTO = 'EXENTO',
  EXONERADO = 'EXONERADO',
  EXPORTACION = 'EXPORTACION',
}

/**
 * Si el IVA de una compra o gasto es crédito fiscal, y si no, por qué.
 * Se congela al escribir el documento. Precedencia (de arriba abajo):
 * NO_VAT, STORE_NOT_CREDITING, SUPPLIER_CUOTA_FIJA, NO_VALID_SUPPLIER_RUC,
 * MISSING_DOCUMENT_NUMBER, CREDITABLE.
 */
export enum VatCreditStatus {
  CREDITABLE = 'CREDITABLE',
  NO_VAT = 'NO_VAT',
  STORE_NOT_CREDITING = 'STORE_NOT_CREDITING',
  SUPPLIER_CUOTA_FIJA = 'SUPPLIER_CUOTA_FIJA',
  NO_VALID_SUPPLIER_RUC = 'NO_VALID_SUPPLIER_RUC',
  MISSING_DOCUMENT_NUMBER = 'MISSING_DOCUMENT_NUMBER',
}

/** Origen de una fila del anexo Crédito Fiscal IVA (solo GraphQL). */
export enum VatCreditSourceType {
  PURCHASE = 'PURCHASE',
  EXPENSE = 'EXPENSE',
}

export enum BranchStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

export enum RoleScope {
  SYSTEM = 'SYSTEM',
  STORE = 'STORE',
}

export enum SessionStatus {
  ACTIVE = 'ACTIVE',
  REVOKED = 'REVOKED',
  EXPIRED = 'EXPIRED',
}

export enum ProductStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  ARCHIVED = 'ARCHIVED',
}

export enum ProductType {
  PRODUCT = 'PRODUCT',
  SERVICE = 'SERVICE',
}

export enum ProductTrackingType {
  NONE = 'NONE',
  BATCH = 'BATCH',
  SERIAL = 'SERIAL',
  BATCH_AND_SERIAL = 'BATCH_AND_SERIAL',
}

export enum CustomerType {
  PERSON = 'PERSON',
  BUSINESS = 'BUSINESS',
}

export enum CustomerStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  BLOCKED = 'BLOCKED',
}

export enum SalesQuoteStatus {
  DRAFT = 'DRAFT',
  SENT = 'SENT',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED',
  CONVERTED = 'CONVERTED',
  CANCELLED = 'CANCELLED',
}

export enum SalesOrderStatus {
  DRAFT = 'DRAFT',
  CONFIRMED = 'CONFIRMED',
  PARTIALLY_FULFILLED = 'PARTIALLY_FULFILLED',
  FULFILLED = 'FULFILLED',
  CANCELLED = 'CANCELLED',
}

export enum SaleStatus {
  DRAFT = 'DRAFT',
  COMPLETED = 'COMPLETED',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
  CREDIT = 'CREDIT',
  CANCELLED = 'CANCELLED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  REFUNDED = 'REFUNDED',
}

export enum SaleSource {
  POS = 'POS',
  ORDER = 'ORDER',
  QUOTE = 'QUOTE',
  ONLINE = 'ONLINE',
  API = 'API',
  IMPORT = 'IMPORT',
  OTHER = 'OTHER',
}

export enum DiscountType {
  PERCENTAGE = 'PERCENTAGE',
  FIXED = 'FIXED',
}

export enum PromotionType {
  PERCENTAGE = 'PERCENTAGE',
  FIXED = 'FIXED',
}

export enum PaymentMethodType {
  CASH = 'CASH',
  CARD = 'CARD',
  BANK_TRANSFER = 'BANK_TRANSFER',
  MOBILE_PAYMENT = 'MOBILE_PAYMENT',
  CHECK = 'CHECK',
  CREDIT = 'CREDIT',
  OTHER = 'OTHER',
}

export enum PaymentStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
  REFUNDED = 'REFUNDED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
}

export enum ReturnStatus {
  DRAFT = 'DRAFT',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum RefundStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  CANCELLED = 'CANCELLED',
}

export enum DocumentType {
  QUOTE = 'QUOTE',
  ORDER = 'ORDER',
  RECEIPT = 'RECEIPT',
  INVOICE = 'INVOICE',
  CREDIT_NOTE = 'CREDIT_NOTE',
  /** Ajuste de inventario por conteo. Documento interno, no fiscal. */
  ADJUSTMENT = 'ADJUSTMENT',
  /** Traslado entre sucursales. Documento interno, no fiscal. */
  TRANSFER = 'TRANSFER',
  /**
   * Documentos de compra. Series propias y no compartidas con las de venta:
   * el índice de `document_sequences` es por tipo, así que reutilizar `ORDER`
   * pondría el pedido de compra y el de venta a avanzar el mismo contador.
   */
  PURCHASE_ORDER = 'PURCHASE_ORDER',
  PURCHASE_RECEIPT = 'PURCHASE_RECEIPT',
  PURCHASE_INVOICE = 'PURCHASE_INVOICE',
  PURCHASE_RETURN = 'PURCHASE_RETURN',
  /**
   * Gasto operativo. Documento interno con serie propia: el papel fiscal lo
   * emitió quien cobró —la factura de la luz, el recibo del alquiler— y esto
   * numera el registro para poder referirse a él.
   */
  EXPENSE = 'EXPENSE',
  /**
   * Entrega a domicilio o retiro en tienda. Documento interno, no fiscal: la
   * factura la emitió la venta, y esto solo numera el despacho para poder
   * nombrarlo por teléfono —"la entrega ENT-000123"—.
   */
  DELIVERY = 'DELIVERY',
  /** Constancia de retención IR en la fuente (`RET-`). Serie por tienda. */
  IR_WITHHOLDING = 'IR_WITHHOLDING',
}

export enum CashSessionStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  CANCELLED = 'CANCELLED',
}

export enum CashMovementType {
  SALE = 'SALE',
  REFUND = 'REFUND',
  DEPOSIT = 'DEPOSIT',
  WITHDRAWAL = 'WITHDRAWAL',
  ADJUSTMENT = 'ADJUSTMENT',
  OPENING = 'OPENING',
  CLOSING = 'CLOSING',
  /**
   * Abono a un fiado. Entra efectivo a la caja, pero no corresponde a ninguna
   * venta del turno; se distingue de DEPOSIT, que es reponer cambio.
   */
  CREDIT_PAYMENT = 'CREDIT_PAYMENT',
}

export enum CreditTransactionType {
  CHARGE = 'CHARGE',
  PAYMENT = 'PAYMENT',
  ADJUSTMENT = 'ADJUSTMENT',
  REFUND = 'REFUND',
  REVERSAL = 'REVERSAL',
}

export enum InventoryMovementType {
  PURCHASE_IN = 'PURCHASE_IN',
  SALE_OUT = 'SALE_OUT',
  RETURN_IN = 'RETURN_IN',
  PURCHASE_RETURN_OUT = 'PURCHASE_RETURN_OUT',
  TRANSFER_IN = 'TRANSFER_IN',
  TRANSFER_OUT = 'TRANSFER_OUT',
  ADJUSTMENT_IN = 'ADJUSTMENT_IN',
  ADJUSTMENT_OUT = 'ADJUSTMENT_OUT',
  DAMAGE_OUT = 'DAMAGE_OUT',
  EXPIRATION_OUT = 'EXPIRATION_OUT',
  RESERVATION = 'RESERVATION',
  RESERVATION_RELEASE = 'RESERVATION_RELEASE',
  STOCK_COUNT = 'STOCK_COUNT',
  MANUAL = 'MANUAL',
}

export enum InventoryAdjustmentStatus {
  DRAFT = 'DRAFT',
  POSTED = 'POSTED',
  CANCELLED = 'CANCELLED',
}

export enum InventoryTransferStatus {
  DRAFT = 'DRAFT',
  REQUESTED = 'REQUESTED',
  APPROVED = 'APPROVED',
  IN_TRANSIT = 'IN_TRANSIT',
  RECEIVED = 'RECEIVED',
  CANCELLED = 'CANCELLED',
}

export enum InventoryCountStatus {
  DRAFT = 'DRAFT',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum InventoryReservationStatus {
  RESERVED = 'RESERVED',
  RELEASED = 'RELEASED',
  CONSUMED = 'CONSUMED',
  CANCELLED = 'CANCELLED',
}

export enum SupplierStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  BLOCKED = 'BLOCKED',
}

export enum SupplierType {
  PERSON = 'PERSON',
  BUSINESS = 'BUSINESS',
}

export enum PurchaseOrderStatus {
  DRAFT = 'DRAFT',
  SENT = 'SENT',
  CONFIRMED = 'CONFIRMED',
  PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED',
  RECEIVED = 'RECEIVED',
  CANCELLED = 'CANCELLED',
  CLOSED = 'CLOSED',
}

export enum PurchaseReceiptStatus {
  DRAFT = 'DRAFT',
  RECEIVED = 'RECEIVED',
  PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED',
  CANCELLED = 'CANCELLED',
}

export enum PurchaseStatus {
  DRAFT = 'DRAFT',
  RECEIVED = 'RECEIVED',
  POSTED = 'POSTED',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
  CREDIT = 'CREDIT',
  CANCELLED = 'CANCELLED',
}

export enum PurchasePaymentStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
  REFUNDED = 'REFUNDED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
}

export enum PurchaseReturnStatus {
  DRAFT = 'DRAFT',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum SupplierTransactionType {
  PURCHASE = 'PURCHASE',
  PAYMENT = 'PAYMENT',
  RETURN = 'RETURN',
  ADJUSTMENT = 'ADJUSTMENT',
  REVERSAL = 'REVERSAL',
  /** Retención IR hecha al proveedor al pagarle: baja lo que se le debe. */
  WITHHOLDING = 'WITHHOLDING',
  /** Retención IR anulada: vuelve lo que se le debe. */
  WITHHOLDING_VOID = 'WITHHOLDING_VOID',
}

export enum CommissionRuleType {
  SALE_PERCENTAGE = 'SALE_PERCENTAGE',
  FIXED_PER_SALE = 'FIXED_PER_SALE',
  FIXED_PER_ITEM = 'FIXED_PER_ITEM',
  PRODUCT_PERCENTAGE = 'PRODUCT_PERCENTAGE',
  CATEGORY_PERCENTAGE = 'CATEGORY_PERCENTAGE',
  TARGET_BONUS = 'TARGET_BONUS',
}

export enum CommissionStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  PAID = 'PAID',
  REVERSED = 'REVERSED',
  CANCELLED = 'CANCELLED',
}

export enum AuditAction {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
  DELETE = 'DELETE',
  RESTORE = 'RESTORE',
  LOGIN = 'LOGIN',
  LOGOUT = 'LOGOUT',
  LOGIN_FAILED = 'LOGIN_FAILED',
  PASSWORD_CHANGED = 'PASSWORD_CHANGED',
  PASSWORD_RESET = 'PASSWORD_RESET',
  EMAIL_VERIFIED = 'EMAIL_VERIFIED',
  INVITE_CREATED = 'INVITE_CREATED',
  INVITE_ACCEPTED = 'INVITE_ACCEPTED',
  PERMISSION_GRANTED = 'PERMISSION_GRANTED',
  PERMISSION_REVOKED = 'PERMISSION_REVOKED',
  ROLE_ASSIGNED = 'ROLE_ASSIGNED',
  ROLE_CHANGED = 'ROLE_CHANGED',
  STATUS_CHANGED = 'STATUS_CHANGED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  POSTED = 'POSTED',
  EXPORTED = 'EXPORTED',
  IMPORTED = 'IMPORTED',
  OTHER = 'OTHER',
}

export enum AuditActorType {
  USER = 'USER',
  SYSTEM = 'SYSTEM',
  API = 'API',
  JOB = 'JOB',
}

export enum NotificationChannel {
  IN_APP = 'IN_APP',
  EMAIL = 'EMAIL',
  SMS = 'SMS',
  PUSH = 'PUSH',
  WHATSAPP = 'WHATSAPP',
}

export enum NotificationPriority {
  LOW = 'LOW',
  NORMAL = 'NORMAL',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

export enum NotificationStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  SENT = 'SENT',
  PARTIALLY_SENT = 'PARTIALLY_SENT',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export enum NotificationDeliveryStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  SENT = 'SENT',
  DELIVERED = 'DELIVERED',
  FAILED = 'FAILED',
  BOUNCED = 'BOUNCED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

export enum NotificationRecipientType {
  USER = 'USER',
  STORE = 'STORE',
  ROLE = 'ROLE',
  SYSTEM = 'SYSTEM',
}

export enum NotificationPreferenceStatus {
  ENABLED = 'ENABLED',
  DISABLED = 'DISABLED',
}

export enum AccountingAccountType {
  ASSET = 'ASSET',
  LIABILITY = 'LIABILITY',
  EQUITY = 'EQUITY',
  REVENUE = 'REVENUE',
  EXPENSE = 'EXPENSE',
}

export enum AccountingNormalBalance {
  DEBIT = 'DEBIT',
  CREDIT = 'CREDIT',
}

export enum AccountingPeriodStatus {
  OPEN = 'OPEN',
  CLOSED = 'CLOSED',
  LOCKED = 'LOCKED',
}

export enum JournalEntryStatus {
  DRAFT = 'DRAFT',
  POSTED = 'POSTED',
  VOIDED = 'VOIDED',
  REVERSED = 'REVERSED',
}

export enum FinancialAccountType {
  BANK = 'BANK',
  CASH = 'CASH',
  OTHER = 'OTHER',
}

export enum BankTransactionType {
  DEPOSIT = 'DEPOSIT',
  WITHDRAWAL = 'WITHDRAWAL',
  FEE = 'FEE',
  INTEREST = 'INTEREST',
  TRANSFER_IN = 'TRANSFER_IN',
  TRANSFER_OUT = 'TRANSFER_OUT',
  ADJUSTMENT = 'ADJUSTMENT',
  OTHER = 'OTHER',
}

export enum BankReconciliationStatus {
  DRAFT = 'DRAFT',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum ExpenseStatus {
  DRAFT = 'DRAFT',
  APPROVED = 'APPROVED',
  POSTED = 'POSTED',
  PARTIALLY_PAID = 'PARTIALLY_PAID',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
}

export enum ExpensePaymentStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export enum AttachmentStatus {
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
  DELETED = 'DELETED',
}

export enum AttachmentVisibility {
  PRIVATE = 'PRIVATE',
  STORE = 'STORE',
  PUBLIC = 'PUBLIC',
}

export enum PriceHistoryChangeType {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
  DEACTIVATE = 'DEACTIVATE',
  OTHER = 'OTHER',
}

export enum DeliveryStatus {
  PENDING = 'PENDING',
  PREPARING = 'PREPARING',
  READY = 'READY',
  IN_TRANSIT = 'IN_TRANSIT',
  DELIVERED = 'DELIVERED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
  RETURNED = 'RETURNED',
}

export enum DeliveryType {
  PICKUP = 'PICKUP',
  LOCAL_DELIVERY = 'LOCAL_DELIVERY',
  THIRD_PARTY = 'THIRD_PARTY',
}

export enum DeliveryPaymentStatus {
  UNPAID = 'UNPAID',
  PAID = 'PAID',
  COD = 'COD',
}

/**
 * Origen de una tasa de cambio. Distinguir la fuente importa: la contabilidad
 * y los reportes fiscales deben usar la tasa oficial del banco central, aunque
 * el negocio venda al público con su propia tasa comercial.
 */
export enum ExchangeRateSource {
  /** Publicada por el banco central (en Nicaragua, el BCN). */
  OFFICIAL = 'OFFICIAL',
  /** Tasa con la que el negocio opera de cara al público. */
  COMMERCIAL = 'COMMERCIAL',
  /** Capturada a mano por un usuario. */
  MANUAL = 'MANUAL',
  /** Importada desde un servicio externo. */
  API = 'API',
}

/**
 * Estado de la suscripción de una tienda.
 *
 * `OVERDUE` es informativo: el cargo venció pero la tienda sigue operando y
 * aparece en la lista de mora. Solo `SUSPENDED` bloquea, y lo pone a mano el
 * superadministrador — suspender automáticamente rompe relaciones comerciales.
 */
export enum SubscriptionStatus {
  TRIAL = 'TRIAL',
  ACTIVE = 'ACTIVE',
  OVERDUE = 'OVERDUE',
  SUSPENDED = 'SUSPENDED',
  CANCELLED = 'CANCELLED',
}

/** Estado de cobro de un cargo de plataforma. */
export enum ChargeStatus {
  PENDING = 'PENDING',
  PARTIAL = 'PARTIAL',
  PAID = 'PAID',
  OVERDUE = 'OVERDUE',
  CANCELLED = 'CANCELLED',
}

/** Forma en que se cobró un cargo. El cobro es presencial: no hay pasarela. */
export enum PlatformPaymentMethod {
  CASH = 'CASH',
  TRANSFER = 'TRANSFER',
  CHECK = 'CHECK',
}

// ─── Registro de enums para GraphQL (code-first) ────────────────────────────

registerEnumType(UserStatus, { name: 'UserStatus' });
registerEnumType(UserTenantStatus, { name: 'UserTenantStatus' });
registerEnumType(PosTemplate, { name: 'PosTemplate' });
registerEnumType(StoreStatus, { name: 'StoreStatus' });
registerEnumType(FiscalRegime, { name: 'FiscalRegime' });
registerEnumType(TaxpayerPersonType, { name: 'TaxpayerPersonType' });
registerEnumType(TaxpayerSize, { name: 'TaxpayerSize' });
registerEnumType(TaxClassification, { name: 'TaxClassification' });
registerEnumType(FiscalReturnAvailability, {
  name: 'FiscalReturnAvailability',
});
registerEnumType(PmdExemptReason, { name: 'PmdExemptReason' });
registerEnumType(VatCreditStatus, { name: 'VatCreditStatus' });
registerEnumType(VatCreditSourceType, { name: 'VatCreditSourceType' });
registerEnumType(BranchStatus, { name: 'BranchStatus' });
registerEnumType(RoleScope, { name: 'RoleScope' });
registerEnumType(SessionStatus, { name: 'SessionStatus' });
registerEnumType(ProductStatus, { name: 'ProductStatus' });
registerEnumType(ProductType, { name: 'ProductType' });
registerEnumType(ProductTrackingType, { name: 'ProductTrackingType' });
registerEnumType(CustomerType, { name: 'CustomerType' });
registerEnumType(CustomerStatus, { name: 'CustomerStatus' });
registerEnumType(SalesQuoteStatus, { name: 'SalesQuoteStatus' });
registerEnumType(SalesOrderStatus, { name: 'SalesOrderStatus' });
registerEnumType(SaleStatus, { name: 'SaleStatus' });
registerEnumType(SaleSource, { name: 'SaleSource' });
registerEnumType(DiscountType, { name: 'DiscountType' });
registerEnumType(PromotionType, { name: 'PromotionType' });
registerEnumType(PaymentMethodType, { name: 'PaymentMethodType' });
registerEnumType(PaymentStatus, { name: 'PaymentStatus' });
registerEnumType(ReturnStatus, { name: 'ReturnStatus' });
registerEnumType(RefundStatus, { name: 'RefundStatus' });
registerEnumType(DocumentType, { name: 'DocumentType' });
registerEnumType(CashSessionStatus, { name: 'CashSessionStatus' });
registerEnumType(CashMovementType, { name: 'CashMovementType' });
registerEnumType(CreditTransactionType, { name: 'CreditTransactionType' });
registerEnumType(InventoryMovementType, { name: 'InventoryMovementType' });
registerEnumType(InventoryAdjustmentStatus, {
  name: 'InventoryAdjustmentStatus',
});
registerEnumType(InventoryTransferStatus, { name: 'InventoryTransferStatus' });
registerEnumType(InventoryCountStatus, { name: 'InventoryCountStatus' });
registerEnumType(InventoryReservationStatus, {
  name: 'InventoryReservationStatus',
});
registerEnumType(SupplierStatus, { name: 'SupplierStatus' });
registerEnumType(SupplierType, { name: 'SupplierType' });
registerEnumType(PurchaseOrderStatus, { name: 'PurchaseOrderStatus' });
registerEnumType(PurchaseReceiptStatus, { name: 'PurchaseReceiptStatus' });
registerEnumType(PurchaseStatus, { name: 'PurchaseStatus' });
registerEnumType(PurchasePaymentStatus, { name: 'PurchasePaymentStatus' });
registerEnumType(PurchaseReturnStatus, { name: 'PurchaseReturnStatus' });
registerEnumType(SupplierTransactionType, { name: 'SupplierTransactionType' });
registerEnumType(CommissionRuleType, { name: 'CommissionRuleType' });
registerEnumType(CommissionStatus, { name: 'CommissionStatus' });
registerEnumType(AuditAction, { name: 'AuditAction' });
registerEnumType(AuditActorType, { name: 'AuditActorType' });
registerEnumType(NotificationChannel, { name: 'NotificationChannel' });
registerEnumType(NotificationPriority, { name: 'NotificationPriority' });
registerEnumType(NotificationStatus, { name: 'NotificationStatus' });
registerEnumType(NotificationDeliveryStatus, {
  name: 'NotificationDeliveryStatus',
});
registerEnumType(NotificationRecipientType, {
  name: 'NotificationRecipientType',
});
registerEnumType(NotificationPreferenceStatus, {
  name: 'NotificationPreferenceStatus',
});
registerEnumType(AccountingAccountType, { name: 'AccountingAccountType' });
registerEnumType(AccountingNormalBalance, { name: 'AccountingNormalBalance' });
registerEnumType(AccountingPeriodStatus, { name: 'AccountingPeriodStatus' });
registerEnumType(JournalEntryStatus, { name: 'JournalEntryStatus' });
registerEnumType(FinancialAccountType, { name: 'FinancialAccountType' });
registerEnumType(BankTransactionType, { name: 'BankTransactionType' });
registerEnumType(BankReconciliationStatus, {
  name: 'BankReconciliationStatus',
});
registerEnumType(ExpenseStatus, { name: 'ExpenseStatus' });
registerEnumType(ExpensePaymentStatus, { name: 'ExpensePaymentStatus' });
registerEnumType(AttachmentStatus, { name: 'AttachmentStatus' });
registerEnumType(AttachmentVisibility, { name: 'AttachmentVisibility' });
registerEnumType(PriceHistoryChangeType, { name: 'PriceHistoryChangeType' });
registerEnumType(DeliveryStatus, { name: 'DeliveryStatus' });
registerEnumType(DeliveryType, { name: 'DeliveryType' });
registerEnumType(DeliveryPaymentStatus, { name: 'DeliveryPaymentStatus' });
registerEnumType(ExchangeRateSource, { name: 'ExchangeRateSource' });
registerEnumType(SubscriptionStatus, { name: 'SubscriptionStatus' });
registerEnumType(ChargeStatus, { name: 'ChargeStatus' });
registerEnumType(PlatformPaymentMethod, { name: 'PlatformPaymentMethod' });

// ─── Personal ────────────────────────────────────────────────────────────────

/**
 * En qué situación está una persona.
 *
 * Las columnas de estado del módulo de personal eran `varchar` sin restricción y
 * aceptaban cualquier cadena. Estos enums son el vocabulario, y la migración
 * `StaffAndCommissions` lo pone también en la base con un `CHECK`: validar solo
 * en la aplicación funciona hasta que un importador escribe `activo` en
 * minúscula y esa persona desaparece de la pantalla sin que nada falle.
 */
export enum EmployeeStatus {
  ACTIVE = 'ACTIVE',
  /** De vacaciones o de permiso: sigue siendo del equipo. */
  ON_LEAVE = 'ON_LEAVE',
  SUSPENDED = 'SUSPENDED',
  TERMINATED = 'TERMINATED',
}

export enum ContractType {
  PERMANENT = 'PERMANENT',
  FIXED_TERM = 'FIXED_TERM',
  TEMPORARY = 'TEMPORARY',
  PART_TIME = 'PART_TIME',
  /** Por servicios profesionales: no es relación laboral. */
  SERVICES = 'SERVICES',
}

export enum ContractStatus {
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  TERMINATED = 'TERMINATED',
}

export enum CompensationType {
  BASE_SALARY = 'BASE_SALARY',
  /** Lo que se paga aparte del sueldo: transporte, alimentación. */
  ALLOWANCE = 'ALLOWANCE',
  BONUS = 'BONUS',
  /** El precio de la hora extra, no un importe pagado. */
  OVERTIME_RATE = 'OVERTIME_RATE',
  OTHER = 'OTHER',
}

export enum AttendanceStatus {
  PRESENT = 'PRESENT',
  LATE = 'LATE',
  ABSENT = 'ABSENT',
  /** Faltó con permiso. */
  EXCUSED = 'EXCUSED',
  HOLIDAY = 'HOLIDAY',
}

export enum LeaveStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

export enum EmployeeDocumentType {
  IDENTITY = 'IDENTITY',
  CONTRACT = 'CONTRACT',
  CERTIFICATE = 'CERTIFICATE',
  MEDICAL = 'MEDICAL',
  OTHER = 'OTHER',
}

/** En qué va una liquidación de comisiones. */
export enum SettlementStatus {
  DRAFT = 'DRAFT',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
}

// ─── Dispositivos del mostrador ──────────────────────────────────────────────

/** Qué es el aparato. */
export enum DeviceKind {
  /** Impresora de tickets. */
  RECEIPT_PRINTER = 'RECEIPT_PRINTER',
  /** Impresora de etiquetas y códigos de barras. */
  LABEL_PRINTER = 'LABEL_PRINTER',
  /** Lector de códigos de barras. */
  BARCODE_SCANNER = 'BARCODE_SCANNER',
  /** Báscula de mostrador. */
  SCALE = 'SCALE',
  /** Gaveta de dinero, casi siempre colgada de la impresora. */
  CASH_DRAWER = 'CASH_DRAWER',
  /** Visor de precios para el cliente. */
  CUSTOMER_DISPLAY = 'CUSTOMER_DISPLAY',
  OTHER = 'OTHER',
}

/** Por dónde se conecta. */
export enum DeviceConnection {
  /** Bluetooth clásico, perfil de puerto serie. Lo de casi toda térmica. */
  BLUETOOTH_CLASSIC = 'BLUETOOTH_CLASSIC',
  /** Bluetooth de baja energía. Es lo único que ve un navegador. */
  BLUETOOTH_LE = 'BLUETOOTH_LE',
  USB = 'USB',
  /** Puerto serie, con o sin adaptador. */
  SERIAL = 'SERIAL',
  /** Por red, casi siempre RAW 9100. */
  NETWORK = 'NETWORK',
  OTHER = 'OTHER',
}

/**
 * En qué idioma habla el aparato.
 *
 * No es un detalle: dos impresoras idénticas por fuera pueden hablar ESC/POS o
 * ZPL, y mandarle lo que no entiende saca metros de papel con basura.
 */
export enum DeviceProtocol {
  /** El de la inmensa mayoría de las térmicas de tickets. */
  ESC_POS = 'ESC_POS',
  /** Zebra y compatibles, para etiquetas. */
  ZPL = 'ZPL',
  /** El otro de etiquetas: TSC, Godex y parecidos. */
  TSPL = 'TSPL',
  /** El lector se comporta como un teclado y "teclea" el código. */
  HID_KEYBOARD = 'HID_KEYBOARD',
  /** Línea de texto por puerto serie, típico de básculas. */
  SERIAL_TEXT = 'SERIAL_TEXT',
  /** Se abre con un pulso que manda la impresora. */
  DRAWER_KICK = 'DRAWER_KICK',
  OTHER = 'OTHER',
}

/** Hasta dónde llega el soporte de Nicore para ese modelo. */
export enum DeviceSupportStatus {
  /** Probado y funciona. */
  SUPPORTED = 'SUPPORTED',
  /** Funciona con reservas: se dice cuáles en las notas. */
  PARTIAL = 'PARTIAL',
  /** Alguien lo pidió y todavía no se ha trabajado. */
  REQUESTED = 'REQUESTED',
  /** Se miró y no se va a soportar. El motivo va en las notas. */
  UNSUPPORTED = 'UNSUPPORTED',
}

/** En qué va el reporte de un aparato que no funcionó. */
export enum DeviceReportStatus {
  /** Llegó y nadie lo ha mirado. */
  OPEN = 'OPEN',
  /** Alguien lo está trabajando. */
  IN_PROGRESS = 'IN_PROGRESS',
  /** Se añadió soporte. */
  RESOLVED = 'RESOLVED',
  /** No se va a soportar, con motivo. */
  DECLINED = 'DECLINED',
}

registerEnumType(DeviceKind, { name: 'DeviceKind' });
registerEnumType(DeviceConnection, { name: 'DeviceConnection' });
registerEnumType(DeviceProtocol, { name: 'DeviceProtocol' });
registerEnumType(DeviceSupportStatus, { name: 'DeviceSupportStatus' });
registerEnumType(DeviceReportStatus, { name: 'DeviceReportStatus' });

registerEnumType(EmployeeStatus, { name: 'EmployeeStatus' });
registerEnumType(ContractType, { name: 'ContractType' });
registerEnumType(ContractStatus, { name: 'ContractStatus' });
registerEnumType(CompensationType, { name: 'CompensationType' });
registerEnumType(AttendanceStatus, { name: 'AttendanceStatus' });
registerEnumType(LeaveStatus, { name: 'LeaveStatus' });
registerEnumType(EmployeeDocumentType, { name: 'EmployeeDocumentType' });
registerEnumType(SettlementStatus, { name: 'SettlementStatus' });

/* ─── Retenciones IR en la fuente ─────────────────────────────────────── */

export enum IrWithholdingStatus {
  ACTIVE = 'ACTIVE',
  VOIDED = 'VOIDED',
}

export enum IrWithholdingSourceType {
  PURCHASE = 'PURCHASE',
  EXPENSE = 'EXPENSE',
}

/** Por qué la tienda no puede retener. */
export enum IrWithholdingDisabledReason {
  /** Perfil fiscal sin "agente retenedor". */
  NOT_WITHHOLDING_AGENT = 'NOT_WITHHOLDING_AGENT',
  /** Régimen sin declarar o cuota fija. */
  NOT_GENERAL_REGIME = 'NOT_GENERAL_REGIME',
  /** El RUC de la tienda no es válido. */
  INVALID_STORE_RUC = 'INVALID_STORE_RUC',
}

/** Qué hacer con la retención de un documento. */
export enum IrWithholdingSuggestion {
  APPLY = 'APPLY',
  BELOW_MINIMUM = 'BELOW_MINIMUM',
  SUPPLIER_CUOTA_FIJA = 'SUPPLIER_CUOTA_FIJA',
  SUPPLIER_EXEMPT = 'SUPPLIER_EXEMPT',
  MISSING_PARTY_ID = 'MISSING_PARTY_ID',
}

export enum IrWithholdingMovement {
  WITHHELD = 'WITHHELD',
  VOIDED = 'VOIDED',
}

registerEnumType(IrWithholdingStatus, { name: 'IrWithholdingStatus' });
registerEnumType(IrWithholdingSourceType, { name: 'IrWithholdingSourceType' });
registerEnumType(IrWithholdingDisabledReason, {
  name: 'IrWithholdingDisabledReason',
});
registerEnumType(IrWithholdingSuggestion, { name: 'IrWithholdingSuggestion' });
registerEnumType(IrWithholdingMovement, { name: 'IrWithholdingMovement' });
