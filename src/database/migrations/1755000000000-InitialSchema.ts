import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migración inicial: crea todos los tipos ENUM, tablas, índices y llaves
 * foráneas del sistema, tal como están definidos en el diagrama de base de
 * datos (mystoresystem.sql).
 */
export class InitialSchema1755000000000 implements MigrationInterface {
  name = 'InitialSchema1755000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
CREATE TYPE "user_status" AS ENUM (
  'ACTIVE',
  'INACTIVE',
  'SUSPENDED',
  'PENDING'
);

CREATE TYPE "user_tenant_status" AS ENUM (
  'ACTIVE',
  'INACTIVE',
  'INVITED',
  'SUSPENDED'
);

CREATE TYPE "store_status" AS ENUM (
  'ACTIVE',
  'INACTIVE',
  'SUSPENDED'
);

CREATE TYPE "branch_status" AS ENUM (
  'ACTIVE',
  'INACTIVE'
);

CREATE TYPE "role_scope" AS ENUM (
  'SYSTEM',
  'STORE'
);

CREATE TYPE "session_status" AS ENUM (
  'ACTIVE',
  'REVOKED',
  'EXPIRED'
);

CREATE TYPE "product_status" AS ENUM (
  'ACTIVE',
  'INACTIVE',
  'ARCHIVED'
);

CREATE TYPE "product_type" AS ENUM (
  'PRODUCT',
  'SERVICE'
);

CREATE TYPE "product_tracking_type" AS ENUM (
  'NONE',
  'BATCH',
  'SERIAL',
  'BATCH_AND_SERIAL'
);

CREATE TYPE "customer_type" AS ENUM (
  'PERSON',
  'BUSINESS'
);

CREATE TYPE "customer_status" AS ENUM (
  'ACTIVE',
  'INACTIVE',
  'BLOCKED'
);

CREATE TYPE "sales_quote_status" AS ENUM (
  'DRAFT',
  'SENT',
  'ACCEPTED',
  'REJECTED',
  'EXPIRED',
  'CONVERTED',
  'CANCELLED'
);

CREATE TYPE "sales_order_status" AS ENUM (
  'DRAFT',
  'CONFIRMED',
  'PARTIALLY_FULFILLED',
  'FULFILLED',
  'CANCELLED'
);

CREATE TYPE "sale_status" AS ENUM (
  'DRAFT',
  'COMPLETED',
  'PARTIALLY_PAID',
  'PAID',
  'CREDIT',
  'CANCELLED',
  'PARTIALLY_REFUNDED',
  'REFUNDED'
);

CREATE TYPE "sale_source" AS ENUM (
  'POS',
  'ORDER',
  'QUOTE',
  'ONLINE',
  'API',
  'IMPORT',
  'OTHER'
);

CREATE TYPE "discount_type" AS ENUM (
  'PERCENTAGE',
  'FIXED'
);

CREATE TYPE "promotion_type" AS ENUM (
  'PERCENTAGE',
  'FIXED'
);

CREATE TYPE "payment_method_type" AS ENUM (
  'CASH',
  'CARD',
  'BANK_TRANSFER',
  'MOBILE_PAYMENT',
  'CHECK',
  'CREDIT',
  'OTHER'
);

CREATE TYPE "payment_status" AS ENUM (
  'PENDING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
  'PARTIALLY_REFUNDED'
);

CREATE TYPE "return_status" AS ENUM (
  'DRAFT',
  'COMPLETED',
  'CANCELLED'
);

CREATE TYPE "refund_status" AS ENUM (
  'PENDING',
  'COMPLETED',
  'PARTIALLY_REFUNDED',
  'CANCELLED'
);

CREATE TYPE "document_type" AS ENUM (
  'QUOTE',
  'ORDER',
  'RECEIPT',
  'INVOICE',
  'CREDIT_NOTE'
);

CREATE TYPE "cash_session_status" AS ENUM (
  'OPEN',
  'CLOSED',
  'CANCELLED'
);

CREATE TYPE "cash_movement_type" AS ENUM (
  'SALE',
  'REFUND',
  'DEPOSIT',
  'WITHDRAWAL',
  'ADJUSTMENT',
  'OPENING',
  'CLOSING'
);

CREATE TYPE "credit_transaction_type" AS ENUM (
  'CHARGE',
  'PAYMENT',
  'ADJUSTMENT',
  'REFUND',
  'REVERSAL'
);

CREATE TYPE "inventory_movement_type" AS ENUM (
  'PURCHASE_IN',
  'SALE_OUT',
  'RETURN_IN',
  'PURCHASE_RETURN_OUT',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'DAMAGE_OUT',
  'EXPIRATION_OUT',
  'RESERVATION',
  'RESERVATION_RELEASE',
  'STOCK_COUNT',
  'MANUAL'
);

CREATE TYPE "inventory_adjustment_status" AS ENUM (
  'DRAFT',
  'POSTED',
  'CANCELLED'
);

CREATE TYPE "inventory_transfer_status" AS ENUM (
  'DRAFT',
  'REQUESTED',
  'APPROVED',
  'IN_TRANSIT',
  'RECEIVED',
  'CANCELLED'
);

CREATE TYPE "inventory_count_status" AS ENUM (
  'DRAFT',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED'
);

CREATE TYPE "inventory_reservation_status" AS ENUM (
  'RESERVED',
  'RELEASED',
  'CONSUMED',
  'CANCELLED'
);

CREATE TYPE "supplier_status" AS ENUM (
  'ACTIVE',
  'INACTIVE',
  'BLOCKED'
);

CREATE TYPE "supplier_type" AS ENUM (
  'PERSON',
  'BUSINESS'
);

CREATE TYPE "purchase_order_status" AS ENUM (
  'DRAFT',
  'SENT',
  'CONFIRMED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CANCELLED',
  'CLOSED'
);

CREATE TYPE "purchase_receipt_status" AS ENUM (
  'DRAFT',
  'RECEIVED',
  'PARTIALLY_RECEIVED',
  'CANCELLED'
);

CREATE TYPE "purchase_status" AS ENUM (
  'DRAFT',
  'RECEIVED',
  'POSTED',
  'PARTIALLY_PAID',
  'PAID',
  'CREDIT',
  'CANCELLED'
);

CREATE TYPE "purchase_payment_status" AS ENUM (
  'PENDING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
  'PARTIALLY_REFUNDED'
);

CREATE TYPE "purchase_return_status" AS ENUM (
  'DRAFT',
  'COMPLETED',
  'CANCELLED'
);

CREATE TYPE "supplier_transaction_type" AS ENUM (
  'PURCHASE',
  'PAYMENT',
  'RETURN',
  'ADJUSTMENT',
  'REVERSAL'
);

CREATE TYPE "commission_rule_type" AS ENUM (
  'SALE_PERCENTAGE',
  'FIXED_PER_SALE',
  'FIXED_PER_ITEM',
  'PRODUCT_PERCENTAGE',
  'CATEGORY_PERCENTAGE',
  'SERVICE_PERCENTAGE',
  'TARGET_BONUS'
);

CREATE TYPE "commission_status" AS ENUM (
  'PENDING',
  'APPROVED',
  'PAID',
  'REVERSED',
  'CANCELLED'
);

CREATE TYPE "audit_action" AS ENUM (
  'CREATE',
  'UPDATE',
  'DELETE',
  'RESTORE',
  'LOGIN',
  'LOGOUT',
  'LOGIN_FAILED',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET',
  'EMAIL_VERIFIED',
  'INVITE_CREATED',
  'INVITE_ACCEPTED',
  'PERMISSION_GRANTED',
  'PERMISSION_REVOKED',
  'ROLE_ASSIGNED',
  'ROLE_CHANGED',
  'STATUS_CHANGED',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'POSTED',
  'EXPORTED',
  'IMPORTED',
  'OTHER'
);

CREATE TYPE "audit_actor_type" AS ENUM (
  'USER',
  'SYSTEM',
  'API',
  'JOB'
);

CREATE TYPE "notification_channel" AS ENUM (
  'IN_APP',
  'EMAIL',
  'SMS',
  'PUSH',
  'WHATSAPP'
);

CREATE TYPE "notification_priority" AS ENUM (
  'LOW',
  'NORMAL',
  'HIGH',
  'URGENT'
);

CREATE TYPE "notification_status" AS ENUM (
  'PENDING',
  'PROCESSING',
  'SENT',
  'PARTIALLY_SENT',
  'FAILED',
  'CANCELLED'
);

CREATE TYPE "notification_delivery_status" AS ENUM (
  'PENDING',
  'PROCESSING',
  'SENT',
  'DELIVERED',
  'FAILED',
  'BOUNCED',
  'REJECTED',
  'CANCELLED'
);

CREATE TYPE "notification_recipient_type" AS ENUM (
  'USER',
  'STORE',
  'ROLE',
  'SYSTEM'
);

CREATE TYPE "notification_preference_status" AS ENUM (
  'ENABLED',
  'DISABLED'
);

CREATE TYPE "accounting_account_type" AS ENUM (
  'ASSET',
  'LIABILITY',
  'EQUITY',
  'REVENUE',
  'EXPENSE'
);

CREATE TYPE "accounting_normal_balance" AS ENUM (
  'DEBIT',
  'CREDIT'
);

CREATE TYPE "accounting_period_status" AS ENUM (
  'OPEN',
  'CLOSED',
  'LOCKED'
);

CREATE TYPE "journal_entry_status" AS ENUM (
  'DRAFT',
  'POSTED',
  'VOIDED',
  'REVERSED'
);

CREATE TYPE "financial_account_type" AS ENUM (
  'BANK',
  'CASH',
  'OTHER'
);

CREATE TYPE "bank_transaction_type" AS ENUM (
  'DEPOSIT',
  'WITHDRAWAL',
  'FEE',
  'INTEREST',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'ADJUSTMENT',
  'OTHER'
);

CREATE TYPE "bank_reconciliation_status" AS ENUM (
  'DRAFT',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED'
);

CREATE TYPE "expense_status" AS ENUM (
  'DRAFT',
  'APPROVED',
  'POSTED',
  'PARTIALLY_PAID',
  'PAID',
  'CANCELLED'
);

CREATE TYPE "expense_payment_status" AS ENUM (
  'PENDING',
  'COMPLETED',
  'FAILED',
  'CANCELLED'
);

CREATE TYPE "appointment_status" AS ENUM (
  'SCHEDULED',
  'CONFIRMED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
  'RESCHEDULED'
);

CREATE TYPE "appointment_payment_status" AS ENUM (
  'UNPAID',
  'PARTIALLY_PAID',
  'PAID'
);

CREATE TYPE "appointment_source" AS ENUM (
  'MANUAL',
  'ONLINE',
  'PHONE',
  'WHATSAPP',
  'API'
);

CREATE TYPE "attachment_status" AS ENUM (
  'ACTIVE',
  'ARCHIVED',
  'DELETED'
);

CREATE TYPE "attachment_visibility" AS ENUM (
  'PRIVATE',
  'STORE',
  'PUBLIC'
);

CREATE TYPE "price_history_change_type" AS ENUM (
  'CREATE',
  'UPDATE',
  'DEACTIVATE',
  'OTHER'
);

CREATE TYPE "delivery_status" AS ENUM (
  'PENDING',
  'PREPARING',
  'READY',
  'IN_TRANSIT',
  'DELIVERED',
  'FAILED',
  'CANCELLED',
  'RETURNED'
);

CREATE TYPE "delivery_type" AS ENUM (
  'PICKUP',
  'LOCAL_DELIVERY',
  'THIRD_PARTY'
);

CREATE TYPE "delivery_payment_status" AS ENUM (
  'UNPAID',
  'PAID',
  'COD'
);

CREATE TABLE "users" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "firstname" varchar(255),
  "lastname" varchar(255),
  "email" varchar(255) UNIQUE NOT NULL,
  "phone" varchar(30),
  "password_hash" varchar(255),
  "identity_document" varchar(50),
  "profile_picture" varchar(500),
  "status" user_status NOT NULL DEFAULT 'ACTIVE',
  "email_verified_at" timestamptz,
  "last_login_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "user_sessions" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "user_id" bigint NOT NULL,
  "refresh_token_hash" varchar(255),
  "ip_address" varchar(64),
  "user_agent" text,
  "device_name" varchar(255),
  "status" session_status NOT NULL DEFAULT 'ACTIVE',
  "expires_at" timestamptz,
  "last_used_at" timestamptz,
  "revoked_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "user_invitations" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint,
  "store_branch_id" bigint,
  "email" varchar(255) NOT NULL,
  "role_id" bigint,
  "token_hash" varchar(255) UNIQUE NOT NULL,
  "invited_by" bigint NOT NULL,
  "expires_at" timestamptz,
  "accepted_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "roles" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "name" varchar(100) NOT NULL,
  "code" varchar(100) NOT NULL,
  "description" varchar(255),
  "scope" role_scope NOT NULL DEFAULT 'STORE',
  "is_system" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "permissions" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "code" varchar(150) UNIQUE NOT NULL,
  "name" varchar(150) NOT NULL,
  "module" varchar(100) NOT NULL,
  "action" varchar(100) NOT NULL,
  "description" varchar(255),
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "role_permissions" (
  "role_id" bigint NOT NULL,
  "permission_id" bigint NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY ("role_id", "permission_id")
);

CREATE TABLE "users_tenants" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "user_id" bigint NOT NULL,
  "role_id" bigint NOT NULL,
  "status" user_tenant_status NOT NULL DEFAULT 'ACTIVE',
  "is_owner" boolean NOT NULL DEFAULT false,
  "invited_at" timestamptz,
  "joined_at" timestamptz,
  "last_access_at" timestamptz,
  "created_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "business_types" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "code" varchar(100) UNIQUE NOT NULL,
  "name" varchar(150) NOT NULL,
  "description" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "stores" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "user_tenant_id" bigint NOT NULL,
  "business_type_id" bigint NOT NULL,
  "name" varchar(255) NOT NULL,
  "legal_name" varchar(255),
  "tax_id" varchar(100),
  "email" varchar(255),
  "phone" varchar(30),
  "address" text,
  "status" store_status NOT NULL DEFAULT 'ACTIVE',
  "currency_code" varchar(3) NOT NULL DEFAULT 'USD',
  "timezone" varchar(100) NOT NULL DEFAULT 'America/Managua',
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "store_branches" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "name" varchar(255) NOT NULL,
  "code" varchar(100) NOT NULL,
  "address" text,
  "phone" varchar(30),
  "status" branch_status NOT NULL DEFAULT 'ACTIVE',
  "is_main" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "store_settings" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "allow_negative_stock" boolean NOT NULL DEFAULT false,
  "allow_credit_sales" boolean NOT NULL DEFAULT false,
  "commission_enabled" boolean NOT NULL DEFAULT false,
  "default_price_list_id" bigint,
  "default_tax_id" bigint,
  "default_payment_method_id" bigint,
  "fiscal_country_code" varchar(3),
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "document_sequences" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint,
  "document_type" document_type NOT NULL,
  "prefix" varchar(30),
  "current_number" bigint NOT NULL DEFAULT 0,
  "padding" integer NOT NULL DEFAULT 6,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "users_tenants_stores" (
  "user_tenant_id" bigint NOT NULL,
  "store_id" bigint NOT NULL,
  "is_default" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY ("user_tenant_id", "store_id")
);

CREATE TABLE "users_tenants_branches" (
  "user_tenant_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY ("user_tenant_id", "store_branch_id")
);

CREATE TABLE "employees" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "employee_code" varchar(100),
  "identity_document" varchar(50),
  "firstname" varchar(255) NOT NULL,
  "lastname" varchar(255) NOT NULL,
  "email" varchar(255),
  "phone" varchar(30),
  "birth_date" date,
  "hire_date" date,
  "termination_date" date,
  "status" varchar(50) NOT NULL DEFAULT 'ACTIVE',
  "address" text,
  "emergency_contact_name" varchar(255),
  "emergency_contact_phone" varchar(30),
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "employee_users" (
  "employee_id" bigint PRIMARY KEY,
  "user_id" bigint UNIQUE NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "employee_branches" (
  "employee_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "is_primary" boolean NOT NULL DEFAULT false,
  "start_date" date,
  "end_date" date,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY ("employee_id", "store_branch_id")
);

CREATE TABLE "departments" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "name" varchar(150) NOT NULL,
  "description" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "positions" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "department_id" bigint,
  "name" varchar(150) NOT NULL,
  "description" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "employee_positions" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "employee_id" bigint NOT NULL,
  "position_id" bigint NOT NULL,
  "start_date" date NOT NULL,
  "end_date" date,
  "is_primary" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "employee_contracts" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "employee_id" bigint NOT NULL,
  "contract_type" varchar(50) NOT NULL,
  "start_date" date NOT NULL,
  "end_date" date,
  "salary" numeric(15,2),
  "currency_code" varchar(3),
  "working_hours" numeric(5,2),
  "status" varchar(50) NOT NULL DEFAULT 'ACTIVE',
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "employee_compensation" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "employee_id" bigint NOT NULL,
  "compensation_type" varchar(50) NOT NULL,
  "amount" numeric(15,2) NOT NULL,
  "currency_code" varchar(3) NOT NULL,
  "effective_from" date NOT NULL,
  "effective_to" date,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "employee_schedules" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "employee_id" bigint NOT NULL,
  "day_of_week" smallint NOT NULL,
  "start_time" time,
  "end_time" time,
  "break_start_time" time,
  "break_end_time" time,
  "is_day_off" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "employee_attendance" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "employee_id" bigint NOT NULL,
  "store_branch_id" bigint,
  "check_in" timestamptz,
  "check_out" timestamptz,
  "worked_minutes" integer,
  "overtime_minutes" integer,
  "status" varchar(50) NOT NULL DEFAULT 'PRESENT',
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "employee_leave_types" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "name" varchar(100) NOT NULL,
  "description" text,
  "is_paid" boolean NOT NULL DEFAULT false,
  "requires_approval" boolean NOT NULL DEFAULT true,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "employee_leaves" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "employee_id" bigint NOT NULL,
  "leave_type_id" bigint NOT NULL,
  "start_date" date NOT NULL,
  "end_date" date NOT NULL,
  "status" varchar(50) NOT NULL DEFAULT 'PENDING',
  "reason" text,
  "approved_by" bigint,
  "approved_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "employee_documents" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "employee_id" bigint NOT NULL,
  "document_type" varchar(100) NOT NULL,
  "name" varchar(255) NOT NULL,
  "file_url" varchar(1000) NOT NULL,
  "expires_at" date,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "employee_status_history" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "employee_id" bigint NOT NULL,
  "old_status" varchar(50),
  "new_status" varchar(50) NOT NULL,
  "reason" text,
  "changed_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "categories" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "parent_id" bigint,
  "name" varchar(150) NOT NULL,
  "code" varchar(100),
  "description" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "brands" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "name" varchar(150) NOT NULL,
  "code" varchar(100),
  "description" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "units" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "code" varchar(50) NOT NULL,
  "name" varchar(100) NOT NULL,
  "abbreviation" varchar(20),
  "decimal_allowed" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "products" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "category_id" bigint,
  "brand_id" bigint,
  "name" varchar(255) NOT NULL,
  "description" text,
  "product_type" product_type NOT NULL DEFAULT 'PRODUCT',
  "status" product_status NOT NULL DEFAULT 'ACTIVE',
  "has_variants" boolean NOT NULL DEFAULT false,
  "image_url" varchar(1000),
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "product_variants" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "product_id" bigint NOT NULL,
  "unit_id" bigint,
  "sku" varchar(100) NOT NULL,
  "barcode" varchar(100),
  "name" varchar(255),
  "cost_price" numeric(15,2) NOT NULL DEFAULT 0,
  "base_price" numeric(15,2) NOT NULL DEFAULT 0,
  "weight" numeric(15,3),
  "status" product_status NOT NULL DEFAULT 'ACTIVE',
  "tracking_type" product_tracking_type NOT NULL DEFAULT 'NONE',
  "is_default" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "price_lists" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "name" varchar(150) NOT NULL,
  "code" varchar(100),
  "currency_code" varchar(3) NOT NULL,
  "is_default" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "price_list_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "price_list_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "price" numeric(15,2) NOT NULL,
  "min_quantity" numeric(15,3),
  "max_quantity" numeric(15,3),
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "taxes" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "code" varchar(100) NOT NULL,
  "name" varchar(150) NOT NULL,
  "rate" numeric(8,4) NOT NULL,
  "is_inclusive" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "product_variant_taxes" (
  "product_variant_id" bigint NOT NULL,
  "tax_id" bigint NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY ("product_variant_id", "tax_id")
);

CREATE TABLE "inventory_lots" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "batch_number" varchar(100) NOT NULL,
  "expiration_date" date,
  "quantity" numeric(15,3) NOT NULL DEFAULT 0,
  "reserved_quantity" numeric(15,3) NOT NULL DEFAULT 0,
  "unit_cost" numeric(15,4),
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "inventory_serials" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "serial_number" varchar(150) NOT NULL,
  "inventory_lot_id" bigint,
  "unit_cost" numeric(15,4),
  "is_available" boolean NOT NULL DEFAULT true,
  "sold_at" timestamptz,
  "returned_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "customers" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "type" customer_type NOT NULL DEFAULT 'PERSON',
  "firstname" varchar(255),
  "lastname" varchar(255),
  "business_name" varchar(255),
  "identity_document" varchar(100),
  "tax_id" varchar(100),
  "email" varchar(255),
  "phone" varchar(30),
  "price_list_id" bigint,
  "status" customer_status NOT NULL DEFAULT 'ACTIVE',
  "credit_enabled" boolean NOT NULL DEFAULT false,
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "customer_addresses" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "customer_id" bigint NOT NULL,
  "label" varchar(100),
  "address" text,
  "city" varchar(100),
  "state" varchar(100),
  "country" varchar(100),
  "postal_code" varchar(30),
  "is_default" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "sales_quotes" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "customer_id" bigint,
  "created_by" bigint NOT NULL,
  "user_tenant_id" bigint,
  "quote_number" varchar(50) NOT NULL,
  "status" sales_quote_status NOT NULL DEFAULT 'DRAFT',
  "valid_until" date,
  "price_list_id" bigint,
  "subtotal" numeric(15,2) NOT NULL DEFAULT 0,
  "discount_total" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_total" numeric(15,2) NOT NULL DEFAULT 0,
  "total" numeric(15,2) NOT NULL DEFAULT 0,
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "sales_quote_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "quote_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "product_name" varchar(255) NOT NULL,
  "sku" varchar(100),
  "quantity" numeric(15,3) NOT NULL,
  "unit_price" numeric(15,2) NOT NULL,
  "discount_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "subtotal" numeric(15,2) NOT NULL,
  "total" numeric(15,2) NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "sales_orders" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "customer_id" bigint,
  "quote_id" bigint,
  "created_by" bigint NOT NULL,
  "user_tenant_id" bigint,
  "order_number" varchar(50) NOT NULL,
  "status" sales_order_status NOT NULL DEFAULT 'DRAFT',
  "expected_date" date,
  "price_list_id" bigint,
  "subtotal" numeric(15,2) NOT NULL DEFAULT 0,
  "discount_total" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_total" numeric(15,2) NOT NULL DEFAULT 0,
  "total" numeric(15,2) NOT NULL DEFAULT 0,
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "sales_order_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "order_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "product_name" varchar(255) NOT NULL,
  "sku" varchar(100),
  "quantity" numeric(15,3) NOT NULL,
  "fulfilled_quantity" numeric(15,3) NOT NULL DEFAULT 0,
  "unit_price" numeric(15,2) NOT NULL,
  "discount_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "subtotal" numeric(15,2) NOT NULL,
  "total" numeric(15,2) NOT NULL
);

CREATE TABLE "sales" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "customer_id" bigint,
  "order_id" bigint,
  "quote_id" bigint,
  "created_by" bigint NOT NULL,
  "user_tenant_id" bigint,
  "sale_number" varchar(50) NOT NULL,
  "source" sale_source NOT NULL DEFAULT 'POS',
  "status" sale_status NOT NULL DEFAULT 'COMPLETED',
  "document_type" document_type NOT NULL DEFAULT 'RECEIPT',
  "price_list_id" bigint,
  "customer_name" varchar(255),
  "customer_tax_id" varchar(100),
  "customer_email" varchar(255),
  "customer_phone" varchar(30),
  "currency_code" varchar(3) NOT NULL DEFAULT 'USD',
  "exchange_rate" numeric(18,6) NOT NULL DEFAULT 1,
  "subtotal" numeric(15,2) NOT NULL DEFAULT 0,
  "discount_total" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_total" numeric(15,2) NOT NULL DEFAULT 0,
  "total" numeric(15,2) NOT NULL DEFAULT 0,
  "paid_total" numeric(15,2) NOT NULL DEFAULT 0,
  "change_total" numeric(15,2) NOT NULL DEFAULT 0,
  "credit_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "accounting_journal_entry_id" bigint,
  "cancellation_reason" text,
  "completed_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "sale_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "sale_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "product_name" varchar(255) NOT NULL,
  "sku" varchar(100),
  "barcode" varchar(100),
  "quantity" numeric(15,3) NOT NULL,
  "unit_price" numeric(15,2) NOT NULL,
  "discount_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "subtotal" numeric(15,2) NOT NULL,
  "total" numeric(15,2) NOT NULL,
  "cost_price_snapshot" numeric(15,2),
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "sale_item_taxes" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "sale_item_id" bigint NOT NULL,
  "tax_id" bigint NOT NULL,
  "tax_name" varchar(150) NOT NULL,
  "tax_rate" numeric(8,4) NOT NULL,
  "tax_amount" numeric(15,2) NOT NULL
);

CREATE TABLE "sale_sellers" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "sale_id" bigint NOT NULL,
  "employee_id" bigint NOT NULL,
  "is_primary" boolean NOT NULL DEFAULT false,
  "allocation_percentage" numeric(7,4) NOT NULL DEFAULT 100,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "sale_discounts" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "sale_id" bigint NOT NULL,
  "promotion_id" bigint,
  "discount_type" discount_type NOT NULL,
  "description" varchar(255),
  "value" numeric(15,4) NOT NULL,
  "amount" numeric(15,2) NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "sale_item_discounts" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "sale_item_id" bigint NOT NULL,
  "promotion_id" bigint,
  "discount_type" discount_type NOT NULL,
  "description" varchar(255),
  "value" numeric(15,4) NOT NULL,
  "amount" numeric(15,2) NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "payment_methods" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "code" varchar(50) NOT NULL,
  "name" varchar(100) NOT NULL,
  "type" payment_method_type NOT NULL,
  "requires_reference" boolean NOT NULL DEFAULT false,
  "allows_change" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "sale_payments" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "sale_id" bigint NOT NULL,
  "payment_method_id" bigint NOT NULL,
  "amount" numeric(15,2) NOT NULL,
  "currency_code" varchar(3) NOT NULL,
  "reference" varchar(255),
  "status" payment_status NOT NULL DEFAULT 'COMPLETED',
  "paid_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "sale_status_history" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "sale_id" bigint NOT NULL,
  "old_status" sale_status,
  "new_status" sale_status NOT NULL,
  "reason" text,
  "changed_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "promotions" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "name" varchar(255) NOT NULL,
  "code" varchar(100),
  "type" promotion_type NOT NULL,
  "value" numeric(15,4) NOT NULL,
  "minimum_subtotal" numeric(15,2),
  "maximum_discount" numeric(15,2),
  "starts_at" timestamptz,
  "ends_at" timestamptz,
  "usage_limit" integer,
  "usage_count" integer NOT NULL DEFAULT 0,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "promotion_products" (
  "promotion_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  PRIMARY KEY ("promotion_id", "product_variant_id")
);

CREATE TABLE "promotion_categories" (
  "promotion_id" bigint NOT NULL,
  "category_id" bigint NOT NULL,
  PRIMARY KEY ("promotion_id", "category_id")
);

CREATE TABLE "sale_returns" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "sale_id" bigint NOT NULL,
  "customer_id" bigint,
  "created_by" bigint NOT NULL,
  "return_number" varchar(50) NOT NULL,
  "status" return_status NOT NULL DEFAULT 'COMPLETED',
  "subtotal" numeric(15,2) NOT NULL DEFAULT 0,
  "discount_total" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_total" numeric(15,2) NOT NULL DEFAULT 0,
  "total" numeric(15,2) NOT NULL DEFAULT 0,
  "reason" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "sale_return_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "return_id" bigint NOT NULL,
  "sale_item_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "quantity" numeric(15,3) NOT NULL,
  "unit_price" numeric(15,2) NOT NULL,
  "discount_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "subtotal" numeric(15,2) NOT NULL,
  "total" numeric(15,2) NOT NULL
);

CREATE TABLE "sale_return_payments" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "return_id" bigint NOT NULL,
  "payment_method_id" bigint NOT NULL,
  "amount" numeric(15,2) NOT NULL,
  "reference" varchar(255),
  "status" refund_status NOT NULL DEFAULT 'COMPLETED',
  "refunded_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "customer_credit_accounts" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "customer_id" bigint NOT NULL,
  "credit_limit" numeric(15,2) NOT NULL DEFAULT 0,
  "current_balance" numeric(15,2) NOT NULL DEFAULT 0,
  "status" varchar(50) NOT NULL DEFAULT 'ACTIVE',
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "customer_credit_transactions" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "credit_account_id" bigint NOT NULL,
  "sale_id" bigint,
  "sale_return_id" bigint,
  "transaction_type" credit_transaction_type NOT NULL,
  "amount" numeric(15,2) NOT NULL,
  "balance_after" numeric(15,2) NOT NULL,
  "reference" varchar(255),
  "notes" text,
  "created_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "cash_registers" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "name" varchar(100) NOT NULL,
  "code" varchar(50) NOT NULL,
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE TABLE "cash_register_sessions" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "cash_register_id" bigint NOT NULL,
  "opened_by" bigint NOT NULL,
  "closed_by" bigint,
  "status" cash_session_status NOT NULL DEFAULT 'OPEN',
  "opening_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "expected_amount" numeric(15,2),
  "counted_amount" numeric(15,2),
  "difference_amount" numeric(15,2),
  "opened_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "closed_at" timestamptz,
  "closing_notes" text
);

CREATE TABLE "cash_movements" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "cash_session_id" bigint NOT NULL,
  "movement_type" cash_movement_type NOT NULL,
  "amount" numeric(15,2) NOT NULL,
  "sale_payment_id" bigint,
  "sale_return_payment_id" bigint,
  "reference" varchar(255),
  "description" text,
  "created_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "inventory_balances" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "quantity" numeric(15,3) NOT NULL DEFAULT 0,
  "reserved_quantity" numeric(15,3) NOT NULL DEFAULT 0,
  "available_quantity" numeric(15,3) NOT NULL DEFAULT 0,
  "average_cost" numeric(15,4) NOT NULL DEFAULT 0,
  "last_cost" numeric(15,4),
  "minimum_stock" numeric(15,3) NOT NULL DEFAULT 0,
  "maximum_stock" numeric(15,3),
  "reorder_point" numeric(15,3) NOT NULL DEFAULT 0,
  "reorder_quantity" numeric(15,3),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "inventory_movements" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "movement_type" inventory_movement_type NOT NULL,
  "quantity" numeric(15,3) NOT NULL,
  "unit_cost" numeric(15,4),
  "quantity_before" numeric(15,3),
  "quantity_after" numeric(15,3),
  "inventory_lot_id" bigint,
  "inventory_serial_id" bigint,
  "sale_item_id" bigint,
  "sale_return_item_id" bigint,
  "purchase_receipt_item_id" bigint,
  "purchase_return_item_id" bigint,
  "adjustment_item_id" bigint,
  "transfer_item_id" bigint,
  "reservation_id" bigint,
  "created_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "inventory_adjustments" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "adjustment_number" varchar(50) NOT NULL,
  "status" inventory_adjustment_status NOT NULL DEFAULT 'DRAFT',
  "reason" varchar(255),
  "notes" text,
  "created_by" bigint NOT NULL,
  "posted_by" bigint,
  "posted_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "inventory_adjustment_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "adjustment_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "system_quantity" numeric(15,3) NOT NULL,
  "counted_quantity" numeric(15,3) NOT NULL,
  "difference_quantity" numeric(15,3) NOT NULL,
  "unit_cost" numeric(15,4),
  "reason" varchar(255)
);

CREATE TABLE "stock_transfers" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "source_branch_id" bigint NOT NULL,
  "destination_branch_id" bigint NOT NULL,
  "transfer_number" varchar(50) NOT NULL,
  "status" inventory_transfer_status NOT NULL DEFAULT 'DRAFT',
  "requested_by" bigint,
  "approved_by" bigint,
  "received_by" bigint,
  "requested_at" timestamptz,
  "approved_at" timestamptz,
  "shipped_at" timestamptz,
  "received_at" timestamptz,
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "stock_transfer_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "transfer_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "requested_quantity" numeric(15,3) NOT NULL,
  "shipped_quantity" numeric(15,3) NOT NULL DEFAULT 0,
  "received_quantity" numeric(15,3) NOT NULL DEFAULT 0,
  "unit_cost" numeric(15,4)
);

CREATE TABLE "inventory_counts" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "count_number" varchar(50) NOT NULL,
  "status" inventory_count_status NOT NULL DEFAULT 'DRAFT',
  "started_by" bigint,
  "completed_by" bigint,
  "started_at" timestamptz,
  "completed_at" timestamptz,
  "notes" text
);

CREATE TABLE "inventory_count_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "count_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "system_quantity" numeric(15,3) NOT NULL,
  "counted_quantity" numeric(15,3) NOT NULL,
  "difference_quantity" numeric(15,3) NOT NULL,
  "unit_cost" numeric(15,4)
);

CREATE TABLE "inventory_reservations" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "sales_order_item_id" bigint,
  "quantity" numeric(15,3) NOT NULL,
  "status" inventory_reservation_status NOT NULL DEFAULT 'RESERVED',
  "expires_at" timestamptz,
  "created_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "suppliers" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "type" supplier_type NOT NULL DEFAULT 'BUSINESS',
  "firstname" varchar(255),
  "lastname" varchar(255),
  "business_name" varchar(255),
  "supplier_code" varchar(100),
  "identity_document" varchar(100),
  "tax_id" varchar(100),
  "email" varchar(255),
  "phone" varchar(30),
  "website" varchar(500),
  "status" supplier_status NOT NULL DEFAULT 'ACTIVE',
  "payment_terms_days" integer NOT NULL DEFAULT 0,
  "credit_limit" numeric(15,2) NOT NULL DEFAULT 0,
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "supplier_contacts" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "supplier_id" bigint NOT NULL,
  "firstname" varchar(255),
  "lastname" varchar(255),
  "position" varchar(150),
  "email" varchar(255),
  "phone" varchar(30),
  "is_primary" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "supplier_addresses" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "supplier_id" bigint NOT NULL,
  "label" varchar(100),
  "address" text,
  "city" varchar(100),
  "state" varchar(100),
  "country" varchar(100),
  "postal_code" varchar(30),
  "is_billing" boolean NOT NULL DEFAULT false,
  "is_shipping" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "supplier_products" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "supplier_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "supplier_sku" varchar(100),
  "last_cost" numeric(15,4),
  "current_cost" numeric(15,4),
  "minimum_order_quantity" numeric(15,3),
  "lead_time_days" integer,
  "is_preferred" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "purchase_orders" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "supplier_id" bigint NOT NULL,
  "created_by" bigint NOT NULL,
  "approved_by" bigint,
  "order_number" varchar(50) NOT NULL,
  "status" purchase_order_status NOT NULL DEFAULT 'DRAFT',
  "order_date" date NOT NULL,
  "expected_date" date,
  "supplier_reference" varchar(255),
  "currency_code" varchar(3) NOT NULL DEFAULT 'USD',
  "exchange_rate" numeric(18,6) NOT NULL DEFAULT 1,
  "subtotal" numeric(15,2) NOT NULL DEFAULT 0,
  "discount_total" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_total" numeric(15,2) NOT NULL DEFAULT 0,
  "total" numeric(15,2) NOT NULL DEFAULT 0,
  "notes" text,
  "accounting_journal_entry_id" bigint,
  "approved_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "purchase_order_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "purchase_order_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "product_name" varchar(255) NOT NULL,
  "sku" varchar(100),
  "ordered_quantity" numeric(15,3) NOT NULL,
  "received_quantity" numeric(15,3) NOT NULL DEFAULT 0,
  "unit_cost" numeric(15,4) NOT NULL,
  "discount_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "subtotal" numeric(15,2) NOT NULL,
  "total" numeric(15,2) NOT NULL
);

CREATE TABLE "purchase_receipts" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "supplier_id" bigint NOT NULL,
  "purchase_order_id" bigint,
  "receipt_number" varchar(50) NOT NULL,
  "status" purchase_receipt_status NOT NULL DEFAULT 'DRAFT',
  "supplier_delivery_reference" varchar(255),
  "received_by" bigint NOT NULL,
  "received_at" timestamptz,
  "notes" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "purchase_receipt_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "purchase_receipt_id" bigint NOT NULL,
  "purchase_order_item_id" bigint,
  "product_variant_id" bigint NOT NULL,
  "received_quantity" numeric(15,3) NOT NULL,
  "unit_cost" numeric(15,4) NOT NULL,
  "inventory_lot_id" bigint,
  "batch_number" varchar(100),
  "expiration_date" date,
  "notes" text
);

CREATE TABLE "purchases" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "supplier_id" bigint NOT NULL,
  "purchase_order_id" bigint,
  "purchase_receipt_id" bigint,
  "created_by" bigint NOT NULL,
  "purchase_number" varchar(50) NOT NULL,
  "supplier_invoice_number" varchar(100),
  "status" purchase_status NOT NULL DEFAULT 'DRAFT',
  "purchase_date" date NOT NULL,
  "due_date" date,
  "currency_code" varchar(3) NOT NULL DEFAULT 'USD',
  "exchange_rate" numeric(18,6) NOT NULL DEFAULT 1,
  "subtotal" numeric(15,2) NOT NULL DEFAULT 0,
  "discount_total" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_total" numeric(15,2) NOT NULL DEFAULT 0,
  "total" numeric(15,2) NOT NULL DEFAULT 0,
  "paid_total" numeric(15,2) NOT NULL DEFAULT 0,
  "credit_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "accounting_journal_entry_id" bigint,
  "cancellation_reason" text,
  "posted_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "purchase_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "purchase_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "product_name" varchar(255) NOT NULL,
  "sku" varchar(100),
  "quantity" numeric(15,3) NOT NULL,
  "unit_cost" numeric(15,4) NOT NULL,
  "discount_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "subtotal" numeric(15,2) NOT NULL,
  "total" numeric(15,2) NOT NULL
);

CREATE TABLE "purchase_item_taxes" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "purchase_item_id" bigint NOT NULL,
  "tax_id" bigint NOT NULL,
  "tax_name" varchar(150) NOT NULL,
  "tax_rate" numeric(8,4) NOT NULL,
  "tax_amount" numeric(15,2) NOT NULL
);

CREATE TABLE "purchase_payments" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "purchase_id" bigint NOT NULL,
  "payment_method_id" bigint,
  "financial_account_id" bigint,
  "cash_session_id" bigint,
  "amount" numeric(15,2) NOT NULL,
  "currency_code" varchar(3) NOT NULL,
  "reference" varchar(255),
  "status" purchase_payment_status NOT NULL DEFAULT 'COMPLETED',
  "paid_at" timestamptz,
  "created_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "purchase_returns" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "supplier_id" bigint NOT NULL,
  "purchase_id" bigint,
  "return_number" varchar(50) NOT NULL,
  "status" purchase_return_status NOT NULL DEFAULT 'DRAFT',
  "reason" text,
  "created_by" bigint NOT NULL,
  "completed_at" timestamptz,
  "subtotal" numeric(15,2) NOT NULL DEFAULT 0,
  "tax_total" numeric(15,2) NOT NULL DEFAULT 0,
  "total" numeric(15,2) NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "purchase_return_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "purchase_return_id" bigint NOT NULL,
  "purchase_item_id" bigint,
  "product_variant_id" bigint NOT NULL,
  "quantity" numeric(15,3) NOT NULL,
  "unit_cost" numeric(15,4) NOT NULL,
  "tax_amount" numeric(15,2) NOT NULL DEFAULT 0,
  "subtotal" numeric(15,2) NOT NULL,
  "total" numeric(15,2) NOT NULL,
  "reason" varchar(255)
);

CREATE TABLE "supplier_credit_accounts" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "supplier_id" bigint NOT NULL,
  "credit_limit" numeric(15,2) NOT NULL DEFAULT 0,
  "current_balance" numeric(15,2) NOT NULL DEFAULT 0,
  "status" varchar(50) NOT NULL DEFAULT 'ACTIVE',
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "supplier_account_transactions" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "supplier_account_id" bigint NOT NULL,
  "purchase_id" bigint,
  "purchase_payment_id" bigint,
  "purchase_return_id" bigint,
  "transaction_type" supplier_transaction_type NOT NULL,
  "amount" numeric(15,2) NOT NULL,
  "balance_after" numeric(15,2) NOT NULL,
  "reference" varchar(255),
  "notes" text,
  "created_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "commission_plans" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "name" varchar(150) NOT NULL,
  "code" varchar(100),
  "description" text,
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE TABLE "commission_rules" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "commission_plan_id" bigint NOT NULL,
  "rule_type" commission_rule_type NOT NULL,
  "percentage" numeric(8,4),
  "fixed_amount" numeric(15,2),
  "minimum_amount" numeric(15,2),
  "target_amount" numeric(15,2),
  "product_variant_id" bigint,
  "category_id" bigint,
  "priority" integer NOT NULL DEFAULT 0,
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE TABLE "employee_commission_plans" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "employee_id" bigint NOT NULL,
  "commission_plan_id" bigint NOT NULL,
  "valid_from" date NOT NULL,
  "valid_to" date,
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE TABLE "commission_entries" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "employee_id" bigint NOT NULL,
  "sale_id" bigint,
  "sale_item_id" bigint,
  "commission_rule_id" bigint,
  "base_amount" numeric(15,2) NOT NULL,
  "rate" numeric(8,4),
  "commission_amount" numeric(15,2) NOT NULL,
  "status" commission_status NOT NULL DEFAULT 'PENDING',
  "calculated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "paid_at" timestamptz,
  "reversal_reason" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "accounting_periods" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "name" varchar(150) NOT NULL,
  "start_date" date NOT NULL,
  "end_date" date NOT NULL,
  "status" accounting_period_status NOT NULL DEFAULT 'OPEN',
  "closed_at" timestamptz,
  "closed_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "accounts" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "parent_id" bigint,
  "code" varchar(50) NOT NULL,
  "name" varchar(255) NOT NULL,
  "account_type" accounting_account_type NOT NULL,
  "normal_balance" accounting_normal_balance NOT NULL,
  "description" text,
  "is_system" boolean NOT NULL DEFAULT false,
  "is_control_account" boolean NOT NULL DEFAULT false,
  "allow_manual_entries" boolean NOT NULL DEFAULT true,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "accounting_journals" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "code" varchar(50) NOT NULL,
  "name" varchar(150) NOT NULL,
  "description" text,
  "is_system" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE TABLE "journal_entries" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "accounting_period_id" bigint NOT NULL,
  "journal_id" bigint NOT NULL,
  "entry_number" varchar(50) NOT NULL,
  "entry_date" date NOT NULL,
  "description" text,
  "status" journal_entry_status NOT NULL DEFAULT 'DRAFT',
  "source_type" varchar(100),
  "source_id" varchar(100),
  "posted_by" bigint,
  "posted_at" timestamptz,
  "reversed_entry_id" bigint,
  "created_by" bigint NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "journal_entry_lines" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "journal_entry_id" bigint NOT NULL,
  "account_id" bigint NOT NULL,
  "line_number" integer NOT NULL,
  "description" text,
  "debit" numeric(18,2) NOT NULL DEFAULT 0,
  "credit" numeric(18,2) NOT NULL DEFAULT 0,
  "customer_id" bigint,
  "supplier_id" bigint,
  "employee_id" bigint,
  "reference" varchar(255),
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "accounting_account_mappings" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "mapping_code" varchar(100) NOT NULL,
  "account_id" bigint NOT NULL,
  "description" text,
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE TABLE "financial_accounts" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint,
  "name" varchar(150) NOT NULL,
  "type" financial_account_type NOT NULL,
  "currency_code" varchar(3) NOT NULL,
  "account_number" varchar(100),
  "bank_name" varchar(150),
  "accounting_account_id" bigint,
  "opening_balance" numeric(18,2) NOT NULL DEFAULT 0,
  "current_balance" numeric(18,2) NOT NULL DEFAULT 0,
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE TABLE "bank_transactions" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "financial_account_id" bigint NOT NULL,
  "transaction_date" date NOT NULL,
  "type" bank_transaction_type NOT NULL,
  "amount" numeric(18,2) NOT NULL,
  "reference" varchar(255),
  "description" text,
  "journal_entry_id" bigint,
  "reconciled" boolean NOT NULL DEFAULT false,
  "reconciled_at" timestamptz,
  "created_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "bank_reconciliations" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "financial_account_id" bigint NOT NULL,
  "statement_start_date" date NOT NULL,
  "statement_end_date" date NOT NULL,
  "opening_balance" numeric(18,2) NOT NULL,
  "closing_balance" numeric(18,2) NOT NULL,
  "system_balance" numeric(18,2) NOT NULL,
  "difference_amount" numeric(18,2) NOT NULL,
  "status" bank_reconciliation_status NOT NULL DEFAULT 'DRAFT',
  "created_by" bigint NOT NULL,
  "completed_by" bigint,
  "completed_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "expense_categories" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "name" varchar(150) NOT NULL,
  "code" varchar(100),
  "description" text,
  "accounting_account_id" bigint,
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE TABLE "expenses" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint,
  "supplier_id" bigint,
  "employee_id" bigint,
  "created_by" bigint NOT NULL,
  "approved_by" bigint,
  "expense_number" varchar(50) NOT NULL,
  "status" expense_status NOT NULL DEFAULT 'DRAFT',
  "expense_date" date NOT NULL,
  "due_date" date,
  "currency_code" varchar(3) NOT NULL DEFAULT 'USD',
  "exchange_rate" numeric(18,6) NOT NULL DEFAULT 1,
  "subtotal" numeric(18,2) NOT NULL DEFAULT 0,
  "tax_total" numeric(18,2) NOT NULL DEFAULT 0,
  "total" numeric(18,2) NOT NULL DEFAULT 0,
  "paid_total" numeric(18,2) NOT NULL DEFAULT 0,
  "outstanding_amount" numeric(18,2) NOT NULL DEFAULT 0,
  "accounting_journal_entry_id" bigint,
  "vendor_reference" varchar(255),
  "description" text,
  "approved_at" timestamptz,
  "posted_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "expense_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "expense_id" bigint NOT NULL,
  "expense_category_id" bigint NOT NULL,
  "description" varchar(255),
  "quantity" numeric(15,3) NOT NULL DEFAULT 1,
  "unit_amount" numeric(18,2) NOT NULL,
  "tax_amount" numeric(18,2) NOT NULL DEFAULT 0,
  "subtotal" numeric(18,2) NOT NULL,
  "total" numeric(18,2) NOT NULL,
  "accounting_account_id" bigint
);

CREATE TABLE "expense_payments" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "expense_id" bigint NOT NULL,
  "payment_method_id" bigint,
  "financial_account_id" bigint,
  "cash_session_id" bigint,
  "amount" numeric(18,2) NOT NULL,
  "currency_code" varchar(3) NOT NULL,
  "reference" varchar(255),
  "status" expense_payment_status NOT NULL DEFAULT 'COMPLETED',
  "paid_at" timestamptz,
  "created_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "service_categories" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "name" varchar(150) NOT NULL,
  "code" varchar(100),
  "description" text,
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE TABLE "services" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "service_category_id" bigint,
  "product_variant_id" bigint UNIQUE NOT NULL,
  "name" varchar(255) NOT NULL,
  "description" text,
  "duration_minutes" integer NOT NULL,
  "buffer_before_minutes" integer NOT NULL DEFAULT 0,
  "buffer_after_minutes" integer NOT NULL DEFAULT 0,
  "requires_appointment" boolean NOT NULL DEFAULT true,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "employee_services" (
  "employee_id" bigint NOT NULL,
  "service_id" bigint NOT NULL,
  "custom_duration_minutes" integer,
  "is_primary" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY ("employee_id", "service_id")
);

CREATE TABLE "appointments" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "customer_id" bigint,
  "employee_id" bigint,
  "created_by" bigint NOT NULL,
  "sale_id" bigint,
  "appointment_number" varchar(50) NOT NULL,
  "status" appointment_status NOT NULL DEFAULT 'SCHEDULED',
  "source" appointment_source NOT NULL DEFAULT 'MANUAL',
  "payment_status" appointment_payment_status NOT NULL DEFAULT 'UNPAID',
  "scheduled_start" timestamptz NOT NULL,
  "scheduled_end" timestamptz NOT NULL,
  "customer_name_snapshot" varchar(255),
  "customer_phone_snapshot" varchar(30),
  "notes" text,
  "cancellation_reason" text,
  "confirmed_at" timestamptz,
  "started_at" timestamptz,
  "completed_at" timestamptz,
  "cancelled_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "appointment_services" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "appointment_id" bigint NOT NULL,
  "service_id" bigint NOT NULL,
  "service_name_snapshot" varchar(255) NOT NULL,
  "duration_minutes" integer NOT NULL,
  "unit_price" numeric(18,2) NOT NULL,
  "discount_amount" numeric(18,2) NOT NULL DEFAULT 0,
  "tax_amount" numeric(18,2) NOT NULL DEFAULT 0,
  "total" numeric(18,2) NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "appointment_status_history" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "appointment_id" bigint NOT NULL,
  "old_status" appointment_status,
  "new_status" appointment_status NOT NULL,
  "reason" text,
  "changed_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "attachments" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint,
  "uploaded_by" bigint,
  "entity_type" varchar(100) NOT NULL,
  "entity_id" varchar(100) NOT NULL,
  "storage_provider" varchar(50) NOT NULL,
  "storage_key" varchar(1000) NOT NULL,
  "original_filename" varchar(500) NOT NULL,
  "stored_filename" varchar(500),
  "mime_type" varchar(150),
  "file_extension" varchar(30),
  "file_size" bigint,
  "checksum" varchar(128),
  "visibility" attachment_visibility NOT NULL DEFAULT 'PRIVATE',
  "status" attachment_status NOT NULL DEFAULT 'ACTIVE',
  "title" varchar(255),
  "description" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "deleted_at" timestamptz
);

CREATE TABLE "notification_templates" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "code" varchar(150) UNIQUE NOT NULL,
  "name" varchar(255) NOT NULL,
  "description" text,
  "channel" notification_channel NOT NULL,
  "subject_template" text,
  "title_template" text,
  "body_template" text,
  "action_url_template" varchar(1000),
  "variables" jsonb,
  "is_system" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "notifications" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint,
  "user_tenant_id" bigint,
  "template_id" bigint,
  "recipient_type" notification_recipient_type NOT NULL DEFAULT 'USER',
  "event_code" varchar(150),
  "priority" notification_priority NOT NULL DEFAULT 'NORMAL',
  "title" varchar(500),
  "body" text,
  "action_url" varchar(1000),
  "entity_type" varchar(100),
  "entity_id" varchar(100),
  "metadata" jsonb,
  "scheduled_at" timestamptz,
  "status" notification_status NOT NULL DEFAULT 'PENDING',
  "processed_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "notification_recipients" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "notification_id" bigint NOT NULL,
  "user_id" bigint NOT NULL,
  "user_tenant_id" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "notification_deliveries" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "notification_id" bigint NOT NULL,
  "recipient_id" bigint NOT NULL,
  "channel" notification_channel NOT NULL,
  "status" notification_delivery_status NOT NULL DEFAULT 'PENDING',
  "provider" varchar(100),
  "provider_message_id" varchar(255),
  "destination" varchar(500),
  "attempt_count" integer NOT NULL DEFAULT 0,
  "error_code" varchar(100),
  "error_message" text,
  "queued_at" timestamptz,
  "sent_at" timestamptz,
  "delivered_at" timestamptz,
  "failed_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "notification_delivery_attempts" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "delivery_id" bigint NOT NULL,
  "attempt_number" integer NOT NULL,
  "status" notification_delivery_status NOT NULL,
  "provider" varchar(100),
  "provider_message_id" varchar(255),
  "error_code" varchar(100),
  "error_message" text,
  "attempted_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "user_notifications" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "notification_id" bigint NOT NULL,
  "user_id" bigint NOT NULL,
  "is_read" boolean NOT NULL DEFAULT false,
  "read_at" timestamptz,
  "is_archived" boolean NOT NULL DEFAULT false,
  "archived_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "notification_preferences" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "user_id" bigint NOT NULL,
  "store_id" bigint,
  "user_tenant_id" bigint,
  "event_code" varchar(150) NOT NULL,
  "channel" notification_channel NOT NULL,
  "status" notification_preference_status NOT NULL DEFAULT 'ENABLED',
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "notification_devices" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "user_id" bigint NOT NULL,
  "device_token" varchar(1000) NOT NULL,
  "platform" varchar(50),
  "device_name" varchar(255),
  "app_version" varchar(50),
  "is_active" boolean NOT NULL DEFAULT true,
  "last_seen_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "notification_events" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "code" varchar(150) UNIQUE NOT NULL,
  "name" varchar(255) NOT NULL,
  "description" text,
  "module" varchar(100) NOT NULL,
  "default_priority" notification_priority NOT NULL DEFAULT 'NORMAL',
  "is_system" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "notification_event_channels" (
  "event_id" bigint NOT NULL,
  "channel" notification_channel NOT NULL,
  "is_enabled_by_default" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY ("event_id", "channel")
);

CREATE TABLE "idempotency_keys" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint,
  "user_id" bigint,
  "key_hash" varchar(255) NOT NULL,
  "operation" varchar(150) NOT NULL,
  "request_hash" varchar(255),
  "response_status" integer,
  "response_body" jsonb,
  "expires_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "audit_logs" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint,
  "store_branch_id" bigint,
  "user_id" bigint,
  "user_tenant_id" bigint,
  "actor_type" audit_actor_type NOT NULL DEFAULT 'USER',
  "action" audit_action NOT NULL,
  "entity_type" varchar(100) NOT NULL,
  "entity_id" varchar(100),
  "description" text,
  "ip_address" varchar(64),
  "user_agent" text,
  "request_id" varchar(100),
  "metadata" jsonb,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "audit_log_changes" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "audit_log_id" bigint NOT NULL,
  "field_name" varchar(150) NOT NULL,
  "old_value" text,
  "new_value" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "product_price_history" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "price_list_id" bigint,
  "old_price" numeric(15,2),
  "new_price" numeric(15,2) NOT NULL,
  "currency_code" varchar(3) NOT NULL,
  "change_type" price_history_change_type NOT NULL DEFAULT 'UPDATE',
  "reason" varchar(255),
  "effective_from" timestamptz NOT NULL,
  "created_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "product_cost_history" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "product_variant_id" bigint NOT NULL,
  "supplier_id" bigint,
  "old_cost" numeric(15,4),
  "new_cost" numeric(15,4) NOT NULL,
  "currency_code" varchar(3) NOT NULL,
  "effective_from" timestamptz NOT NULL,
  "source_type" varchar(100),
  "source_id" varchar(100),
  "reason" varchar(255),
  "created_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "branch_settings" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "allow_negative_stock" boolean,
  "allow_credit_sales" boolean,
  "commission_enabled" boolean,
  "default_price_list_id" bigint,
  "default_tax_id" bigint,
  "default_payment_method_id" bigint,
  "currency_code" varchar(3),
  "timezone" varchar(100),
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "deliveries" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "store_id" bigint NOT NULL,
  "store_branch_id" bigint NOT NULL,
  "sale_id" bigint,
  "sales_order_id" bigint,
  "customer_id" bigint,
  "delivery_number" varchar(50) NOT NULL,
  "type" delivery_type NOT NULL DEFAULT 'LOCAL_DELIVERY',
  "status" delivery_status NOT NULL DEFAULT 'PENDING',
  "payment_status" delivery_payment_status NOT NULL DEFAULT 'UNPAID',
  "recipient_name" varchar(255),
  "recipient_phone" varchar(30),
  "address" text,
  "city" varchar(100),
  "state" varchar(100),
  "country" varchar(100),
  "latitude" numeric(10,7),
  "longitude" numeric(10,7),
  "delivery_notes" text,
  "scheduled_at" timestamptz,
  "prepared_at" timestamptz,
  "shipped_at" timestamptz,
  "delivered_at" timestamptz,
  "failed_at" timestamptz,
  "cancelled_at" timestamptz,
  "created_by" bigint,
  "delivered_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  "updated_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "delivery_items" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "delivery_id" bigint NOT NULL,
  "sale_item_id" bigint,
  "sales_order_item_id" bigint,
  "product_variant_id" bigint NOT NULL,
  "quantity" numeric(15,3) NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "delivery_status_history" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "delivery_id" bigint NOT NULL,
  "old_status" delivery_status,
  "new_status" delivery_status NOT NULL,
  "reason" text,
  "changed_by" bigint,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE "delivery_addresses" (
  "id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  "uuid" uuid UNIQUE NOT NULL,
  "delivery_id" bigint UNIQUE NOT NULL,
  "recipient_name" varchar(255) NOT NULL,
  "recipient_phone" varchar(30),
  "address" text NOT NULL,
  "city" varchar(100),
  "state" varchar(100),
  "country" varchar(100),
  "postal_code" varchar(30),
  "latitude" numeric(10,7),
  "longitude" numeric(10,7),
  "reference" text,
  "created_at" timestamptz NOT NULL DEFAULT (CURRENT_TIMESTAMP)
);

CREATE INDEX ON "users" ("status");

CREATE INDEX ON "user_sessions" ("user_id");

CREATE INDEX ON "user_sessions" ("status");

CREATE INDEX ON "user_sessions" ("expires_at");

CREATE INDEX ON "user_sessions" ("last_used_at");

CREATE INDEX ON "user_invitations" ("store_id");

CREATE INDEX ON "user_invitations" ("store_branch_id");

CREATE INDEX ON "user_invitations" ("email");

CREATE INDEX ON "user_invitations" ("role_id");

CREATE INDEX ON "user_invitations" ("invited_by");

CREATE INDEX ON "user_invitations" ("expires_at");

CREATE UNIQUE INDEX ON "roles" ("code", "scope");

CREATE INDEX ON "users_tenants" ("user_id");

CREATE INDEX ON "users_tenants" ("role_id");

CREATE INDEX ON "users_tenants" ("status");

CREATE INDEX ON "stores" ("user_tenant_id");

CREATE INDEX ON "stores" ("business_type_id");

CREATE INDEX ON "stores" ("status");

CREATE INDEX ON "stores" ("user_tenant_id", "name");

CREATE INDEX ON "store_branches" ("store_id");

CREATE UNIQUE INDEX ON "store_branches" ("store_id", "code");

CREATE INDEX ON "store_branches" ("store_id", "name");

CREATE INDEX ON "store_settings" ("store_id");

CREATE INDEX ON "document_sequences" ("store_id");

CREATE INDEX ON "document_sequences" ("store_branch_id");

CREATE INDEX ON "document_sequences" ("document_type");

CREATE UNIQUE INDEX ON "document_sequences" ("store_id", "store_branch_id", "document_type");

CREATE INDEX ON "employees" ("store_id");

CREATE INDEX ON "employees" ("employee_code");

CREATE INDEX ON "employees" ("identity_document");

CREATE UNIQUE INDEX ON "employees" ("store_id", "employee_code");

CREATE INDEX ON "employee_branches" ("store_branch_id");

CREATE UNIQUE INDEX ON "departments" ("store_id", "name");

CREATE UNIQUE INDEX ON "positions" ("store_id", "name");

CREATE INDEX ON "employee_positions" ("employee_id");

CREATE INDEX ON "employee_positions" ("position_id");

CREATE INDEX ON "employee_contracts" ("employee_id");

CREATE INDEX ON "employee_contracts" ("status");

CREATE INDEX ON "employee_compensation" ("employee_id");

CREATE INDEX ON "employee_compensation" ("compensation_type");

CREATE INDEX ON "employee_compensation" ("effective_from");

CREATE INDEX ON "employee_schedules" ("employee_id");

CREATE INDEX ON "employee_schedules" ("employee_id", "day_of_week");

CREATE INDEX ON "employee_attendance" ("employee_id");

CREATE INDEX ON "employee_attendance" ("store_branch_id");

CREATE INDEX ON "employee_attendance" ("check_in");

CREATE UNIQUE INDEX ON "employee_leave_types" ("store_id", "name");

CREATE INDEX ON "employee_documents" ("employee_id");

CREATE INDEX ON "employee_documents" ("document_type");

CREATE INDEX ON "employee_documents" ("expires_at");

CREATE INDEX ON "employee_status_history" ("employee_id");

CREATE INDEX ON "employee_status_history" ("created_at");

CREATE INDEX ON "categories" ("store_id");

CREATE INDEX ON "categories" ("parent_id");

CREATE UNIQUE INDEX ON "categories" ("store_id", "name");

CREATE UNIQUE INDEX ON "categories" ("store_id", "code");

CREATE INDEX ON "brands" ("store_id");

CREATE UNIQUE INDEX ON "brands" ("store_id", "name");

CREATE UNIQUE INDEX ON "brands" ("store_id", "code");

CREATE INDEX ON "units" ("store_id");

CREATE INDEX ON "units" ("code");

CREATE UNIQUE INDEX ON "units" ("store_id", "code");

CREATE INDEX ON "products" ("store_id");

CREATE INDEX ON "products" ("category_id");

CREATE INDEX ON "products" ("brand_id");

CREATE INDEX ON "products" ("status");

CREATE INDEX ON "product_variants" ("store_id");

CREATE INDEX ON "product_variants" ("product_id");

CREATE INDEX ON "product_variants" ("unit_id");

CREATE INDEX ON "product_variants" ("tracking_type");

CREATE UNIQUE INDEX ON "product_variants" ("store_id", "sku");

CREATE UNIQUE INDEX ON "product_variants" ("store_id", "barcode");

CREATE INDEX ON "price_lists" ("store_id");

CREATE UNIQUE INDEX ON "price_lists" ("store_id", "code");

CREATE INDEX ON "price_list_items" ("product_variant_id");

CREATE UNIQUE INDEX ON "price_list_items" ("price_list_id", "product_variant_id", "min_quantity");

CREATE INDEX ON "taxes" ("store_id");

CREATE UNIQUE INDEX ON "taxes" ("store_id", "code");

CREATE INDEX ON "inventory_lots" ("store_branch_id");

CREATE INDEX ON "inventory_lots" ("product_variant_id");

CREATE INDEX ON "inventory_lots" ("batch_number");

CREATE INDEX ON "inventory_lots" ("expiration_date");

CREATE UNIQUE INDEX ON "inventory_lots" ("store_branch_id", "product_variant_id", "batch_number");

CREATE INDEX ON "inventory_serials" ("store_branch_id");

CREATE INDEX ON "inventory_serials" ("product_variant_id");

CREATE INDEX ON "inventory_serials" ("inventory_lot_id");

CREATE INDEX ON "inventory_serials" ("serial_number");

CREATE UNIQUE INDEX ON "inventory_serials" ("store_branch_id", "serial_number");

CREATE INDEX ON "customers" ("store_id");

CREATE INDEX ON "customers" ("identity_document");

CREATE INDEX ON "customers" ("tax_id");

CREATE INDEX ON "customers" ("email");

CREATE INDEX ON "customers" ("status");

CREATE INDEX ON "customer_addresses" ("customer_id");

CREATE INDEX ON "sales_quotes" ("store_id");

CREATE INDEX ON "sales_quotes" ("store_branch_id");

CREATE INDEX ON "sales_quotes" ("customer_id");

CREATE INDEX ON "sales_quotes" ("created_by");

CREATE INDEX ON "sales_quotes" ("status");

CREATE INDEX ON "sales_quotes" ("quote_number");

CREATE UNIQUE INDEX ON "sales_quotes" ("store_branch_id", "quote_number");

CREATE INDEX ON "sales_orders" ("store_id");

CREATE INDEX ON "sales_orders" ("store_branch_id");

CREATE INDEX ON "sales_orders" ("customer_id");

CREATE INDEX ON "sales_orders" ("quote_id");

CREATE INDEX ON "sales_orders" ("created_by");

CREATE INDEX ON "sales_orders" ("status");

CREATE INDEX ON "sales_orders" ("order_number");

CREATE UNIQUE INDEX ON "sales_orders" ("store_branch_id", "order_number");

CREATE INDEX ON "sales" ("store_id");

CREATE INDEX ON "sales" ("store_branch_id");

CREATE INDEX ON "sales" ("customer_id");

CREATE INDEX ON "sales" ("order_id");

CREATE INDEX ON "sales" ("quote_id");

CREATE INDEX ON "sales" ("created_by");

CREATE INDEX ON "sales" ("status");

CREATE INDEX ON "sales" ("sale_number");

CREATE INDEX ON "sales" ("accounting_journal_entry_id");

CREATE UNIQUE INDEX ON "sales" ("store_branch_id", "sale_number");

CREATE INDEX ON "sale_items" ("sale_id");

CREATE INDEX ON "sale_items" ("product_variant_id");

CREATE UNIQUE INDEX ON "sale_sellers" ("sale_id", "employee_id");

CREATE INDEX ON "payment_methods" ("store_id");

CREATE UNIQUE INDEX ON "payment_methods" ("store_id", "code");

CREATE INDEX ON "sale_payments" ("sale_id");

CREATE INDEX ON "sale_payments" ("payment_method_id");

CREATE INDEX ON "sale_payments" ("status");

CREATE INDEX ON "sale_status_history" ("sale_id");

CREATE INDEX ON "sale_status_history" ("new_status");

CREATE INDEX ON "sale_status_history" ("created_at");

CREATE INDEX ON "sale_status_history" ("sale_id", "created_at");

CREATE INDEX ON "promotions" ("store_id");

CREATE INDEX ON "promotions" ("code");

CREATE UNIQUE INDEX ON "promotions" ("store_id", "code");

CREATE INDEX ON "sale_returns" ("store_id");

CREATE INDEX ON "sale_returns" ("store_branch_id");

CREATE INDEX ON "sale_returns" ("sale_id");

CREATE INDEX ON "sale_returns" ("customer_id");

CREATE INDEX ON "sale_returns" ("return_number");

CREATE UNIQUE INDEX ON "sale_returns" ("store_branch_id", "return_number");

CREATE UNIQUE INDEX ON "customer_credit_accounts" ("store_id", "customer_id");

CREATE INDEX ON "cash_registers" ("store_id");

CREATE INDEX ON "cash_registers" ("store_branch_id");

CREATE UNIQUE INDEX ON "cash_registers" ("store_branch_id", "code");

CREATE INDEX ON "cash_register_sessions" ("cash_register_id");

CREATE INDEX ON "cash_register_sessions" ("opened_by");

CREATE INDEX ON "cash_register_sessions" ("closed_by");

CREATE INDEX ON "cash_register_sessions" ("status");

CREATE INDEX ON "cash_movements" ("cash_session_id");

CREATE INDEX ON "cash_movements" ("movement_type");

CREATE INDEX ON "cash_movements" ("created_at");

CREATE INDEX ON "inventory_balances" ("store_branch_id");

CREATE INDEX ON "inventory_balances" ("product_variant_id");

CREATE UNIQUE INDEX ON "inventory_balances" ("store_branch_id", "product_variant_id");

CREATE INDEX ON "inventory_movements" ("store_branch_id");

CREATE INDEX ON "inventory_movements" ("product_variant_id");

CREATE INDEX ON "inventory_movements" ("movement_type");

CREATE INDEX ON "inventory_movements" ("inventory_lot_id");

CREATE INDEX ON "inventory_movements" ("inventory_serial_id");

CREATE INDEX ON "inventory_movements" ("created_at");

CREATE INDEX ON "inventory_adjustments" ("store_id");

CREATE INDEX ON "inventory_adjustments" ("store_branch_id");

CREATE INDEX ON "inventory_adjustments" ("status");

CREATE INDEX ON "inventory_adjustments" ("adjustment_number");

CREATE UNIQUE INDEX ON "inventory_adjustments" ("store_branch_id", "adjustment_number");

CREATE INDEX ON "stock_transfers" ("store_id");

CREATE INDEX ON "stock_transfers" ("source_branch_id");

CREATE INDEX ON "stock_transfers" ("destination_branch_id");

CREATE INDEX ON "stock_transfers" ("status");

CREATE UNIQUE INDEX ON "stock_transfers" ("store_id", "transfer_number");

CREATE INDEX ON "stock_transfer_items" ("transfer_id");

CREATE INDEX ON "stock_transfer_items" ("product_variant_id");

CREATE INDEX ON "inventory_counts" ("store_branch_id");

CREATE INDEX ON "inventory_counts" ("status");

CREATE UNIQUE INDEX ON "inventory_counts" ("store_branch_id", "count_number");

CREATE INDEX ON "inventory_count_items" ("count_id");

CREATE INDEX ON "inventory_count_items" ("product_variant_id");

CREATE UNIQUE INDEX ON "inventory_count_items" ("count_id", "product_variant_id");

CREATE INDEX ON "inventory_reservations" ("store_branch_id");

CREATE INDEX ON "inventory_reservations" ("product_variant_id");

CREATE INDEX ON "inventory_reservations" ("status");

CREATE INDEX ON "inventory_reservations" ("expires_at");

CREATE INDEX ON "suppliers" ("store_id");

CREATE INDEX ON "suppliers" ("supplier_code");

CREATE INDEX ON "suppliers" ("tax_id");

CREATE UNIQUE INDEX ON "suppliers" ("store_id", "supplier_code");

CREATE INDEX ON "supplier_products" ("supplier_id");

CREATE INDEX ON "supplier_products" ("product_variant_id");

CREATE UNIQUE INDEX ON "supplier_products" ("supplier_id", "product_variant_id");

CREATE INDEX ON "purchase_orders" ("store_id");

CREATE INDEX ON "purchase_orders" ("store_branch_id");

CREATE INDEX ON "purchase_orders" ("supplier_id");

CREATE INDEX ON "purchase_orders" ("status");

CREATE INDEX ON "purchase_orders" ("order_number");

CREATE UNIQUE INDEX ON "purchase_orders" ("store_branch_id", "order_number");

CREATE INDEX ON "purchase_receipts" ("store_branch_id");

CREATE INDEX ON "purchase_receipts" ("supplier_id");

CREATE UNIQUE INDEX ON "purchase_receipts" ("store_branch_id", "receipt_number");

CREATE INDEX ON "purchases" ("store_id");

CREATE INDEX ON "purchases" ("store_branch_id");

CREATE INDEX ON "purchases" ("supplier_id");

CREATE INDEX ON "purchases" ("status");

CREATE INDEX ON "purchases" ("purchase_number");

CREATE INDEX ON "purchases" ("supplier_invoice_number");

CREATE UNIQUE INDEX ON "purchases" ("store_branch_id", "purchase_number");

CREATE INDEX ON "purchase_returns" ("store_branch_id");

CREATE INDEX ON "purchase_returns" ("supplier_id");

CREATE INDEX ON "purchase_returns" ("purchase_id");

CREATE INDEX ON "purchase_returns" ("return_number");

CREATE UNIQUE INDEX ON "purchase_returns" ("store_branch_id", "return_number");

CREATE UNIQUE INDEX ON "supplier_credit_accounts" ("store_id", "supplier_id");

CREATE INDEX ON "commission_plans" ("store_id");

CREATE UNIQUE INDEX ON "commission_plans" ("store_id", "code");

CREATE INDEX ON "accounting_periods" ("store_id");

CREATE INDEX ON "accounting_periods" ("status");

CREATE UNIQUE INDEX ON "accounting_periods" ("store_id", "start_date", "end_date");

CREATE INDEX ON "accounts" ("store_id");

CREATE INDEX ON "accounts" ("parent_id");

CREATE INDEX ON "accounts" ("account_type");

CREATE UNIQUE INDEX ON "accounts" ("store_id", "code");

CREATE INDEX ON "accounting_journals" ("store_id");

CREATE UNIQUE INDEX ON "accounting_journals" ("store_id", "code");

CREATE INDEX ON "journal_entries" ("store_id");

CREATE INDEX ON "journal_entries" ("accounting_period_id");

CREATE INDEX ON "journal_entries" ("journal_id");

CREATE INDEX ON "journal_entries" ("entry_number");

CREATE INDEX ON "journal_entries" ("status");

CREATE INDEX ON "journal_entries" ("source_type");

CREATE INDEX ON "journal_entries" ("source_id");

CREATE UNIQUE INDEX ON "journal_entries" ("store_id", "entry_number");

CREATE INDEX ON "journal_entry_lines" ("journal_entry_id");

CREATE INDEX ON "journal_entry_lines" ("account_id");

CREATE INDEX ON "journal_entry_lines" ("customer_id");

CREATE INDEX ON "journal_entry_lines" ("supplier_id");

CREATE INDEX ON "journal_entry_lines" ("employee_id");

CREATE UNIQUE INDEX ON "journal_entry_lines" ("journal_entry_id", "line_number");

CREATE INDEX ON "accounting_account_mappings" ("store_id");

CREATE INDEX ON "accounting_account_mappings" ("mapping_code");

CREATE UNIQUE INDEX ON "accounting_account_mappings" ("store_id", "mapping_code");

CREATE INDEX ON "financial_accounts" ("store_id");

CREATE INDEX ON "financial_accounts" ("store_branch_id");

CREATE INDEX ON "financial_accounts" ("type");

CREATE INDEX ON "bank_reconciliations" ("financial_account_id");

CREATE INDEX ON "bank_reconciliations" ("status");

CREATE INDEX ON "expense_categories" ("store_id");

CREATE UNIQUE INDEX ON "expense_categories" ("store_id", "name");

CREATE UNIQUE INDEX ON "expense_categories" ("store_id", "code");

CREATE INDEX ON "expenses" ("store_id");

CREATE INDEX ON "expenses" ("store_branch_id");

CREATE INDEX ON "expenses" ("supplier_id");

CREATE INDEX ON "expenses" ("employee_id");

CREATE INDEX ON "expenses" ("status");

CREATE INDEX ON "expenses" ("expense_number");

CREATE UNIQUE INDEX ON "expenses" ("store_id", "expense_number");

CREATE INDEX ON "service_categories" ("store_id");

CREATE UNIQUE INDEX ON "service_categories" ("store_id", "name");

CREATE UNIQUE INDEX ON "service_categories" ("store_id", "code");

CREATE INDEX ON "services" ("store_id");

CREATE INDEX ON "services" ("service_category_id");

CREATE UNIQUE INDEX ON "services" ("store_id", "name");

CREATE INDEX ON "appointments" ("store_branch_id");

CREATE INDEX ON "appointments" ("customer_id");

CREATE INDEX ON "appointments" ("employee_id");

CREATE INDEX ON "appointments" ("status");

CREATE INDEX ON "appointments" ("scheduled_start");

CREATE UNIQUE INDEX ON "appointments" ("store_branch_id", "appointment_number");

CREATE INDEX ON "attachments" ("store_id");

CREATE INDEX ON "attachments" ("uploaded_by");

CREATE INDEX ON "attachments" ("entity_type");

CREATE INDEX ON "attachments" ("entity_id");

CREATE INDEX ON "attachments" ("status");

CREATE INDEX ON "attachments" ("entity_type", "entity_id");

CREATE INDEX ON "notifications" ("store_id");

CREATE INDEX ON "notifications" ("user_tenant_id");

CREATE INDEX ON "notifications" ("template_id");

CREATE INDEX ON "notifications" ("event_code");

CREATE INDEX ON "notifications" ("status");

CREATE INDEX ON "notifications" ("scheduled_at");

CREATE INDEX ON "notifications" ("created_at");

CREATE UNIQUE INDEX ON "notification_recipients" ("notification_id", "user_id");

CREATE INDEX ON "notification_deliveries" ("notification_id");

CREATE INDEX ON "notification_deliveries" ("recipient_id");

CREATE INDEX ON "notification_deliveries" ("channel");

CREATE INDEX ON "notification_deliveries" ("status");

CREATE INDEX ON "notification_deliveries" ("provider_message_id");

CREATE UNIQUE INDEX ON "notification_delivery_attempts" ("delivery_id", "attempt_number");

CREATE UNIQUE INDEX ON "user_notifications" ("user_id", "notification_id");

CREATE INDEX ON "user_notifications" ("user_id", "is_read", "created_at");

CREATE INDEX ON "notification_preferences" ("user_id");

CREATE INDEX ON "notification_preferences" ("store_id");

CREATE INDEX ON "notification_preferences" ("user_tenant_id");

CREATE INDEX ON "notification_preferences" ("event_code");

CREATE INDEX ON "notification_preferences" ("channel");

CREATE INDEX ON "notification_devices" ("user_id");

CREATE INDEX ON "notification_devices" ("device_token");

CREATE INDEX ON "notification_devices" ("platform");

CREATE INDEX ON "notification_devices" ("is_active");

CREATE UNIQUE INDEX ON "notification_devices" ("user_id", "device_token");

CREATE INDEX ON "idempotency_keys" ("store_id");

CREATE INDEX ON "idempotency_keys" ("user_id");

CREATE INDEX ON "idempotency_keys" ("operation");

CREATE INDEX ON "idempotency_keys" ("expires_at");

CREATE UNIQUE INDEX ON "idempotency_keys" ("store_id", "key_hash");

CREATE INDEX ON "audit_logs" ("store_id");

CREATE INDEX ON "audit_logs" ("store_branch_id");

CREATE INDEX ON "audit_logs" ("user_id");

CREATE INDEX ON "audit_logs" ("user_tenant_id");

CREATE INDEX ON "audit_logs" ("action");

CREATE INDEX ON "audit_logs" ("entity_type");

CREATE INDEX ON "audit_logs" ("entity_id");

CREATE INDEX ON "audit_logs" ("request_id");

CREATE INDEX ON "audit_logs" ("created_at");

CREATE INDEX ON "audit_logs" ("store_id", "created_at");

CREATE INDEX ON "audit_logs" ("entity_type", "entity_id", "created_at");

CREATE INDEX ON "audit_log_changes" ("audit_log_id");

CREATE INDEX ON "audit_log_changes" ("field_name");

CREATE INDEX ON "product_price_history" ("store_id");

CREATE INDEX ON "product_price_history" ("product_variant_id");

CREATE INDEX ON "product_price_history" ("price_list_id");

CREATE INDEX ON "product_price_history" ("change_type");

CREATE INDEX ON "product_price_history" ("effective_from");

CREATE INDEX ON "product_price_history" ("product_variant_id", "effective_from");

CREATE INDEX ON "product_price_history" ("price_list_id", "product_variant_id", "effective_from");

CREATE INDEX ON "product_cost_history" ("store_id");

CREATE INDEX ON "product_cost_history" ("product_variant_id");

CREATE INDEX ON "product_cost_history" ("supplier_id");

CREATE INDEX ON "product_cost_history" ("effective_from");

CREATE INDEX ON "product_cost_history" ("product_variant_id", "effective_from");

CREATE INDEX ON "product_cost_history" ("supplier_id", "product_variant_id", "effective_from");

CREATE UNIQUE INDEX ON "branch_settings" ("store_branch_id");

CREATE INDEX ON "deliveries" ("store_id");

CREATE INDEX ON "deliveries" ("store_branch_id");

CREATE INDEX ON "deliveries" ("sale_id");

CREATE INDEX ON "deliveries" ("sales_order_id");

CREATE INDEX ON "deliveries" ("customer_id");

CREATE INDEX ON "deliveries" ("delivery_number");

CREATE INDEX ON "deliveries" ("type");

CREATE INDEX ON "deliveries" ("status");

CREATE INDEX ON "deliveries" ("scheduled_at");

CREATE INDEX ON "deliveries" ("delivered_at");

CREATE UNIQUE INDEX ON "deliveries" ("store_branch_id", "delivery_number");

CREATE INDEX ON "deliveries" ("store_branch_id", "scheduled_at");

CREATE INDEX ON "delivery_items" ("delivery_id");

CREATE INDEX ON "delivery_items" ("sale_item_id");

CREATE INDEX ON "delivery_items" ("sales_order_item_id");

CREATE INDEX ON "delivery_items" ("product_variant_id");

CREATE INDEX ON "delivery_items" ("delivery_id", "product_variant_id");

CREATE INDEX ON "delivery_status_history" ("delivery_id");

CREATE INDEX ON "delivery_status_history" ("new_status");

CREATE INDEX ON "delivery_status_history" ("created_at");

CREATE INDEX ON "delivery_status_history" ("delivery_id", "created_at");

ALTER TABLE "user_sessions" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "user_invitations" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "user_invitations" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "user_invitations" ADD FOREIGN KEY ("role_id") REFERENCES "roles" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "user_invitations" ADD FOREIGN KEY ("invited_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "users_tenants" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "users_tenants" ADD FOREIGN KEY ("role_id") REFERENCES "roles" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "users_tenants" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "role_permissions" ADD FOREIGN KEY ("role_id") REFERENCES "roles" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "role_permissions" ADD FOREIGN KEY ("permission_id") REFERENCES "permissions" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "stores" ADD FOREIGN KEY ("user_tenant_id") REFERENCES "users_tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "stores" ADD FOREIGN KEY ("business_type_id") REFERENCES "business_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "store_branches" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "users_tenants_stores" ADD FOREIGN KEY ("user_tenant_id") REFERENCES "users_tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "users_tenants_stores" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "users_tenants_branches" ADD FOREIGN KEY ("user_tenant_id") REFERENCES "users_tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "users_tenants_branches" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "store_settings" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "store_settings" ADD FOREIGN KEY ("default_price_list_id") REFERENCES "price_lists" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "store_settings" ADD FOREIGN KEY ("default_tax_id") REFERENCES "taxes" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "store_settings" ADD FOREIGN KEY ("default_payment_method_id") REFERENCES "payment_methods" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "document_sequences" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "document_sequences" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employees" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_users" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_users" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_branches" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_branches" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "departments" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "positions" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "positions" ADD FOREIGN KEY ("department_id") REFERENCES "departments" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_positions" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_positions" ADD FOREIGN KEY ("position_id") REFERENCES "positions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_contracts" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_compensation" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_schedules" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_attendance" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_attendance" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_leave_types" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_leaves" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_leaves" ADD FOREIGN KEY ("leave_type_id") REFERENCES "employee_leave_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_leaves" ADD FOREIGN KEY ("approved_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_documents" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_status_history" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_status_history" ADD FOREIGN KEY ("changed_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "categories" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "categories" ADD FOREIGN KEY ("parent_id") REFERENCES "categories" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "brands" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "units" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "products" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "products" ADD FOREIGN KEY ("category_id") REFERENCES "categories" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "products" ADD FOREIGN KEY ("brand_id") REFERENCES "brands" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_variants" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_variants" ADD FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_variants" ADD FOREIGN KEY ("unit_id") REFERENCES "units" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "price_lists" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "price_list_items" ADD FOREIGN KEY ("price_list_id") REFERENCES "price_lists" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "price_list_items" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "taxes" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_variant_taxes" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_variant_taxes" ADD FOREIGN KEY ("tax_id") REFERENCES "taxes" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_lots" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_lots" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_lots" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_serials" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_serials" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_serials" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_serials" ADD FOREIGN KEY ("inventory_lot_id") REFERENCES "inventory_lots" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "customers" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "customers" ADD FOREIGN KEY ("price_list_id") REFERENCES "price_lists" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "customer_addresses" ADD FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_quotes" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_quotes" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_quotes" ADD FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_quotes" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_quotes" ADD FOREIGN KEY ("user_tenant_id") REFERENCES "users_tenants" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_quotes" ADD FOREIGN KEY ("price_list_id") REFERENCES "price_lists" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_quote_items" ADD FOREIGN KEY ("quote_id") REFERENCES "sales_quotes" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_quote_items" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_orders" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_orders" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_orders" ADD FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_orders" ADD FOREIGN KEY ("quote_id") REFERENCES "sales_quotes" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_orders" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_orders" ADD FOREIGN KEY ("user_tenant_id") REFERENCES "users_tenants" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_orders" ADD FOREIGN KEY ("price_list_id") REFERENCES "price_lists" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_order_items" ADD FOREIGN KEY ("order_id") REFERENCES "sales_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales_order_items" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales" ADD FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales" ADD FOREIGN KEY ("order_id") REFERENCES "sales_orders" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales" ADD FOREIGN KEY ("quote_id") REFERENCES "sales_quotes" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales" ADD FOREIGN KEY ("user_tenant_id") REFERENCES "users_tenants" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales" ADD FOREIGN KEY ("price_list_id") REFERENCES "price_lists" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_items" ADD FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_items" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_item_taxes" ADD FOREIGN KEY ("sale_item_id") REFERENCES "sale_items" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_item_taxes" ADD FOREIGN KEY ("tax_id") REFERENCES "taxes" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_sellers" ADD FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_sellers" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_discounts" ADD FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_payments" ADD FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_payments" ADD FOREIGN KEY ("payment_method_id") REFERENCES "payment_methods" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_status_history" ADD FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_status_history" ADD FOREIGN KEY ("changed_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "promotions" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "promotion_products" ADD FOREIGN KEY ("promotion_id") REFERENCES "promotions" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "promotion_products" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "promotion_categories" ADD FOREIGN KEY ("promotion_id") REFERENCES "promotions" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "promotion_categories" ADD FOREIGN KEY ("category_id") REFERENCES "categories" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_discounts" ADD FOREIGN KEY ("promotion_id") REFERENCES "promotions" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_item_discounts" ADD FOREIGN KEY ("promotion_id") REFERENCES "promotions" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_item_discounts" ADD FOREIGN KEY ("sale_item_id") REFERENCES "sale_items" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_returns" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_returns" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_returns" ADD FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_returns" ADD FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_returns" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_return_items" ADD FOREIGN KEY ("return_id") REFERENCES "sale_returns" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_return_items" ADD FOREIGN KEY ("sale_item_id") REFERENCES "sale_items" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_return_items" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_return_payments" ADD FOREIGN KEY ("return_id") REFERENCES "sale_returns" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sale_return_payments" ADD FOREIGN KEY ("payment_method_id") REFERENCES "payment_methods" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "customer_credit_accounts" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "customer_credit_accounts" ADD FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "customer_credit_transactions" ADD FOREIGN KEY ("credit_account_id") REFERENCES "customer_credit_accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "customer_credit_transactions" ADD FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "customer_credit_transactions" ADD FOREIGN KEY ("sale_return_id") REFERENCES "sale_returns" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "customer_credit_transactions" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "payment_methods" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "cash_registers" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "cash_registers" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "cash_register_sessions" ADD FOREIGN KEY ("cash_register_id") REFERENCES "cash_registers" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "cash_register_sessions" ADD FOREIGN KEY ("opened_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "cash_register_sessions" ADD FOREIGN KEY ("closed_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "cash_movements" ADD FOREIGN KEY ("cash_session_id") REFERENCES "cash_register_sessions" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "cash_movements" ADD FOREIGN KEY ("sale_payment_id") REFERENCES "sale_payments" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "cash_movements" ADD FOREIGN KEY ("sale_return_payment_id") REFERENCES "sale_return_payments" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "cash_movements" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_balances" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_balances" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_balances" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("inventory_lot_id") REFERENCES "inventory_lots" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("inventory_serial_id") REFERENCES "inventory_serials" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("sale_item_id") REFERENCES "sale_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("sale_return_item_id") REFERENCES "sale_return_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("purchase_receipt_item_id") REFERENCES "purchase_receipt_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("purchase_return_item_id") REFERENCES "purchase_return_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("adjustment_item_id") REFERENCES "inventory_adjustment_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("transfer_item_id") REFERENCES "stock_transfer_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "inventory_movements" ADD FOREIGN KEY ("reservation_id") REFERENCES "inventory_reservations" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "suppliers" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "supplier_contacts" ADD FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "supplier_addresses" ADD FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "supplier_products" ADD FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "supplier_products" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_orders" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_orders" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_orders" ADD FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_orders" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_orders" ADD FOREIGN KEY ("approved_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_order_items" ADD FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_order_items" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_receipts" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_receipts" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_receipts" ADD FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_receipts" ADD FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_receipts" ADD FOREIGN KEY ("received_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_receipt_items" ADD FOREIGN KEY ("purchase_receipt_id") REFERENCES "purchase_receipts" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_receipt_items" ADD FOREIGN KEY ("purchase_order_item_id") REFERENCES "purchase_order_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_receipt_items" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_receipt_items" ADD FOREIGN KEY ("inventory_lot_id") REFERENCES "inventory_lots" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchases" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchases" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchases" ADD FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchases" ADD FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchases" ADD FOREIGN KEY ("purchase_receipt_id") REFERENCES "purchase_receipts" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchases" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_items" ADD FOREIGN KEY ("purchase_id") REFERENCES "purchases" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_items" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_item_taxes" ADD FOREIGN KEY ("purchase_item_id") REFERENCES "purchase_items" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_item_taxes" ADD FOREIGN KEY ("tax_id") REFERENCES "taxes" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_payments" ADD FOREIGN KEY ("purchase_id") REFERENCES "purchases" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_payments" ADD FOREIGN KEY ("payment_method_id") REFERENCES "payment_methods" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_returns" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_returns" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_returns" ADD FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_returns" ADD FOREIGN KEY ("purchase_id") REFERENCES "purchases" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_returns" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_return_items" ADD FOREIGN KEY ("purchase_return_id") REFERENCES "purchase_returns" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_return_items" ADD FOREIGN KEY ("purchase_item_id") REFERENCES "purchase_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchase_return_items" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "supplier_credit_accounts" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "supplier_credit_accounts" ADD FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "supplier_account_transactions" ADD FOREIGN KEY ("supplier_account_id") REFERENCES "supplier_credit_accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "supplier_account_transactions" ADD FOREIGN KEY ("purchase_id") REFERENCES "purchases" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "supplier_account_transactions" ADD FOREIGN KEY ("purchase_payment_id") REFERENCES "purchase_payments" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "supplier_account_transactions" ADD FOREIGN KEY ("purchase_return_id") REFERENCES "purchase_returns" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "commission_plans" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "commission_rules" ADD FOREIGN KEY ("commission_plan_id") REFERENCES "commission_plans" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "commission_rules" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "commission_rules" ADD FOREIGN KEY ("category_id") REFERENCES "categories" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_commission_plans" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_commission_plans" ADD FOREIGN KEY ("commission_plan_id") REFERENCES "commission_plans" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "commission_entries" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "commission_entries" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "commission_entries" ADD FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "commission_entries" ADD FOREIGN KEY ("sale_item_id") REFERENCES "sale_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "commission_entries" ADD FOREIGN KEY ("commission_rule_id") REFERENCES "commission_rules" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "accounting_periods" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "accounting_periods" ADD FOREIGN KEY ("closed_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "accounts" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "accounts" ADD FOREIGN KEY ("parent_id") REFERENCES "accounts" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "accounting_journals" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "journal_entries" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "journal_entries" ADD FOREIGN KEY ("accounting_period_id") REFERENCES "accounting_periods" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "journal_entries" ADD FOREIGN KEY ("journal_id") REFERENCES "accounting_journals" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "journal_entries" ADD FOREIGN KEY ("posted_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "journal_entries" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "journal_entries" ADD FOREIGN KEY ("reversed_entry_id") REFERENCES "journal_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "journal_entry_lines" ADD FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "journal_entry_lines" ADD FOREIGN KEY ("account_id") REFERENCES "accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "journal_entry_lines" ADD FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "journal_entry_lines" ADD FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "journal_entry_lines" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "accounting_account_mappings" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "accounting_account_mappings" ADD FOREIGN KEY ("account_id") REFERENCES "accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "sales" ADD FOREIGN KEY ("accounting_journal_entry_id") REFERENCES "journal_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "purchases" ADD FOREIGN KEY ("accounting_journal_entry_id") REFERENCES "journal_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expenses" ADD FOREIGN KEY ("accounting_journal_entry_id") REFERENCES "journal_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "financial_accounts" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "financial_accounts" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "financial_accounts" ADD FOREIGN KEY ("accounting_account_id") REFERENCES "accounts" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "bank_transactions" ADD FOREIGN KEY ("financial_account_id") REFERENCES "financial_accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "bank_transactions" ADD FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "bank_transactions" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "bank_reconciliations" ADD FOREIGN KEY ("financial_account_id") REFERENCES "financial_accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "bank_reconciliations" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "bank_reconciliations" ADD FOREIGN KEY ("completed_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expense_categories" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expense_categories" ADD FOREIGN KEY ("accounting_account_id") REFERENCES "accounts" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expenses" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expenses" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expenses" ADD FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expenses" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expenses" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expenses" ADD FOREIGN KEY ("approved_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expense_items" ADD FOREIGN KEY ("expense_id") REFERENCES "expenses" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expense_items" ADD FOREIGN KEY ("expense_category_id") REFERENCES "expense_categories" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expense_items" ADD FOREIGN KEY ("accounting_account_id") REFERENCES "accounts" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expense_payments" ADD FOREIGN KEY ("expense_id") REFERENCES "expenses" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expense_payments" ADD FOREIGN KEY ("payment_method_id") REFERENCES "payment_methods" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expense_payments" ADD FOREIGN KEY ("financial_account_id") REFERENCES "financial_accounts" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expense_payments" ADD FOREIGN KEY ("cash_session_id") REFERENCES "cash_register_sessions" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "expense_payments" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "service_categories" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "services" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "services" ADD FOREIGN KEY ("service_category_id") REFERENCES "service_categories" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "services" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_services" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "employee_services" ADD FOREIGN KEY ("service_id") REFERENCES "services" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "appointments" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "appointments" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "appointments" ADD FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "appointments" ADD FOREIGN KEY ("employee_id") REFERENCES "employees" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "appointments" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "appointments" ADD FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "appointment_services" ADD FOREIGN KEY ("appointment_id") REFERENCES "appointments" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "appointment_services" ADD FOREIGN KEY ("service_id") REFERENCES "services" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "appointment_status_history" ADD FOREIGN KEY ("appointment_id") REFERENCES "appointments" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "appointment_status_history" ADD FOREIGN KEY ("changed_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "attachments" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "attachments" ADD FOREIGN KEY ("uploaded_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notifications" ADD FOREIGN KEY ("template_id") REFERENCES "notification_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notifications" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notifications" ADD FOREIGN KEY ("user_tenant_id") REFERENCES "users_tenants" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notification_recipients" ADD FOREIGN KEY ("notification_id") REFERENCES "notifications" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notification_recipients" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notification_recipients" ADD FOREIGN KEY ("user_tenant_id") REFERENCES "users_tenants" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notification_deliveries" ADD FOREIGN KEY ("notification_id") REFERENCES "notifications" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notification_deliveries" ADD FOREIGN KEY ("recipient_id") REFERENCES "notification_recipients" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notification_delivery_attempts" ADD FOREIGN KEY ("delivery_id") REFERENCES "notification_deliveries" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "user_notifications" ADD FOREIGN KEY ("notification_id") REFERENCES "notifications" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "user_notifications" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notification_preferences" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notification_preferences" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notification_preferences" ADD FOREIGN KEY ("user_tenant_id") REFERENCES "users_tenants" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notification_devices" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "notification_event_channels" ADD FOREIGN KEY ("event_id") REFERENCES "notification_events" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "idempotency_keys" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "idempotency_keys" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "audit_logs" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "audit_logs" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "audit_logs" ADD FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "audit_logs" ADD FOREIGN KEY ("user_tenant_id") REFERENCES "users_tenants" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "audit_log_changes" ADD FOREIGN KEY ("audit_log_id") REFERENCES "audit_logs" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_price_history" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_price_history" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_price_history" ADD FOREIGN KEY ("price_list_id") REFERENCES "price_lists" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_price_history" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_cost_history" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_cost_history" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_cost_history" ADD FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "product_cost_history" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "branch_settings" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "branch_settings" ADD FOREIGN KEY ("default_price_list_id") REFERENCES "price_lists" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "branch_settings" ADD FOREIGN KEY ("default_tax_id") REFERENCES "taxes" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "branch_settings" ADD FOREIGN KEY ("default_payment_method_id") REFERENCES "payment_methods" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "deliveries" ADD FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "deliveries" ADD FOREIGN KEY ("store_branch_id") REFERENCES "store_branches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "deliveries" ADD FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "deliveries" ADD FOREIGN KEY ("sales_order_id") REFERENCES "sales_orders" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "deliveries" ADD FOREIGN KEY ("customer_id") REFERENCES "customers" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "deliveries" ADD FOREIGN KEY ("created_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "deliveries" ADD FOREIGN KEY ("delivered_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "delivery_items" ADD FOREIGN KEY ("delivery_id") REFERENCES "deliveries" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "delivery_items" ADD FOREIGN KEY ("sale_item_id") REFERENCES "sale_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "delivery_items" ADD FOREIGN KEY ("sales_order_item_id") REFERENCES "sales_order_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "delivery_items" ADD FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "delivery_status_history" ADD FOREIGN KEY ("delivery_id") REFERENCES "deliveries" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "delivery_status_history" ADD FOREIGN KEY ("changed_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE "delivery_addresses" ADD FOREIGN KEY ("delivery_id") REFERENCES "deliveries" ("id") ON DELETE CASCADE ON UPDATE CASCADE DEFERRABLE INITIALLY IMMEDIATE;

    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Revierte el esquema completo (solo seguro en la migración inicial).
    const tables = (await queryRunner.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename != 'migrations'`,
    )) as { tablename: string }[];
    for (const t of tables) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${t.tablename}" CASCADE`);
    }
    await queryRunner.query(`
      DROP TYPE IF EXISTS "user_status" CASCADE;
      DROP TYPE IF EXISTS "user_tenant_status" CASCADE;
      DROP TYPE IF EXISTS "store_status" CASCADE;
      DROP TYPE IF EXISTS "branch_status" CASCADE;
      DROP TYPE IF EXISTS "role_scope" CASCADE;
      DROP TYPE IF EXISTS "session_status" CASCADE;
      DROP TYPE IF EXISTS "product_status" CASCADE;
      DROP TYPE IF EXISTS "product_type" CASCADE;
      DROP TYPE IF EXISTS "product_tracking_type" CASCADE;
      DROP TYPE IF EXISTS "customer_type" CASCADE;
      DROP TYPE IF EXISTS "customer_status" CASCADE;
      DROP TYPE IF EXISTS "sales_quote_status" CASCADE;
      DROP TYPE IF EXISTS "sales_order_status" CASCADE;
      DROP TYPE IF EXISTS "sale_status" CASCADE;
      DROP TYPE IF EXISTS "sale_source" CASCADE;
      DROP TYPE IF EXISTS "discount_type" CASCADE;
      DROP TYPE IF EXISTS "promotion_type" CASCADE;
      DROP TYPE IF EXISTS "payment_method_type" CASCADE;
      DROP TYPE IF EXISTS "payment_status" CASCADE;
      DROP TYPE IF EXISTS "return_status" CASCADE;
      DROP TYPE IF EXISTS "refund_status" CASCADE;
      DROP TYPE IF EXISTS "document_type" CASCADE;
      DROP TYPE IF EXISTS "cash_session_status" CASCADE;
      DROP TYPE IF EXISTS "cash_movement_type" CASCADE;
      DROP TYPE IF EXISTS "credit_transaction_type" CASCADE;
      DROP TYPE IF EXISTS "inventory_movement_type" CASCADE;
      DROP TYPE IF EXISTS "inventory_adjustment_status" CASCADE;
      DROP TYPE IF EXISTS "inventory_transfer_status" CASCADE;
      DROP TYPE IF EXISTS "inventory_count_status" CASCADE;
      DROP TYPE IF EXISTS "inventory_reservation_status" CASCADE;
      DROP TYPE IF EXISTS "supplier_status" CASCADE;
      DROP TYPE IF EXISTS "supplier_type" CASCADE;
      DROP TYPE IF EXISTS "purchase_order_status" CASCADE;
      DROP TYPE IF EXISTS "purchase_receipt_status" CASCADE;
      DROP TYPE IF EXISTS "purchase_status" CASCADE;
      DROP TYPE IF EXISTS "purchase_payment_status" CASCADE;
      DROP TYPE IF EXISTS "purchase_return_status" CASCADE;
      DROP TYPE IF EXISTS "supplier_transaction_type" CASCADE;
      DROP TYPE IF EXISTS "commission_rule_type" CASCADE;
      DROP TYPE IF EXISTS "commission_status" CASCADE;
      DROP TYPE IF EXISTS "audit_action" CASCADE;
      DROP TYPE IF EXISTS "audit_actor_type" CASCADE;
      DROP TYPE IF EXISTS "notification_channel" CASCADE;
      DROP TYPE IF EXISTS "notification_priority" CASCADE;
      DROP TYPE IF EXISTS "notification_status" CASCADE;
      DROP TYPE IF EXISTS "notification_delivery_status" CASCADE;
      DROP TYPE IF EXISTS "notification_recipient_type" CASCADE;
      DROP TYPE IF EXISTS "notification_preference_status" CASCADE;
      DROP TYPE IF EXISTS "accounting_account_type" CASCADE;
      DROP TYPE IF EXISTS "accounting_normal_balance" CASCADE;
      DROP TYPE IF EXISTS "accounting_period_status" CASCADE;
      DROP TYPE IF EXISTS "journal_entry_status" CASCADE;
      DROP TYPE IF EXISTS "financial_account_type" CASCADE;
      DROP TYPE IF EXISTS "bank_transaction_type" CASCADE;
      DROP TYPE IF EXISTS "bank_reconciliation_status" CASCADE;
      DROP TYPE IF EXISTS "expense_status" CASCADE;
      DROP TYPE IF EXISTS "expense_payment_status" CASCADE;
      DROP TYPE IF EXISTS "appointment_status" CASCADE;
      DROP TYPE IF EXISTS "appointment_payment_status" CASCADE;
      DROP TYPE IF EXISTS "appointment_source" CASCADE;
      DROP TYPE IF EXISTS "attachment_status" CASCADE;
      DROP TYPE IF EXISTS "attachment_visibility" CASCADE;
      DROP TYPE IF EXISTS "price_history_change_type" CASCADE;
      DROP TYPE IF EXISTS "delivery_status" CASCADE;
      DROP TYPE IF EXISTS "delivery_type" CASCADE;
      DROP TYPE IF EXISTS "delivery_payment_status" CASCADE;
    `);
  }
}
