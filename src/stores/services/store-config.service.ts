import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { AuditWriterService } from '../../audit/services/audit-writer.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { AuditAction, PosTemplate, StoreStatus } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { resolveTaxIdChange } from '../../utils/ruc';
import { UpdateStoreProfileInput } from '../dto/update-store-profile.input';
import { UpdateStoreSettingsInput } from '../dto/update-store-settings.input';
import { StoreSetting } from '../entities/store-setting.entity';
import { Store } from '../entities/store.entity';
import { PosSettingsView } from '../models/pos-settings-view';
import { StoreConfigView } from '../models/store-config-view';

type Row = Record<string, string | boolean | null>;

const text = (
  value: string | boolean | null | undefined,
): string | undefined =>
  typeof value === 'string' && value.trim().length > 0 ? value : undefined;

const flag = (value: string | boolean | null): boolean =>
  value === true || value === 't';

/**
 * La configuración de la tienda: leerla y mantenerla.
 *
 * Existe porque el dueño **no podía cambiar nada de su propia tienda**: el
 * nombre, el RUC, si se fía, con qué límite o si se comisiona quedaban fijos
 * desde el alta que hace Nicore, y la única salida era pedir que se lo tocaran
 * en la base. Un negocio que se muda de local o que decide dejar de fiar no
 * puede depender de eso.
 *
 * Se parte en dos mutaciones y no una porque son dos decisiones distintas: los
 * datos del negocio los corrige quien los tiene mal escritos; la operación la
 * cambia quien decide cómo se vende. Juntarlas obligaría a mandar las dos cosas
 * para tocar una.
 */
@Injectable()
export class StoreConfigService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditWriterService,
  ) {}

  async find(scope: TenantScope, storeUuid: string): Promise<StoreConfigView> {
    const storeId = this.singleStoreId(scope);

    const [row] = await this.dataSource.query<Row[]>(
      `
      SELECT s.uuid::text AS uuid, s.name, s.legal_name, s.tax_id, s.email,
             s.phone, s.address, s.currency_code, s.timezone,
             s.status::text AS status, s.created_at,
             bt.name AS business_type_name,
             cfg.allow_negative_stock, cfg.allow_credit_sales,
             cfg.default_credit_limit::text AS default_credit_limit,
             cfg.cash_session_per_user, cfg.tax_enabled, cfg.commission_enabled,
             cfg.selected_template,
             cfg.fiscal_country_code,
             pl.name AS price_list_name, t.name AS tax_name,
             pm.name AS payment_method_name,
             (SELECT count(*) FROM sales v
               WHERE v.store_id = s.id AND v.status <> 'DRAFT')::text AS sales_count,
             (SELECT count(*) FROM store_branches b
               WHERE b.store_id = s.id AND b.deleted_at IS NULL)::text AS branch_count,
             -- El dueño cuenta: es un usuario de la tienda como los demás, y
             -- dejarlo fuera hacía que una tienda recién abierta dijera "0
             -- usuarios" con su dueño dentro.
             (SELECT count(*) FROM users_tenants ut
               WHERE ut.id = s.user_tenant_id
                  OR EXISTS (SELECT 1 FROM users_tenants_stores uts
                              WHERE uts.user_tenant_id = ut.id
                                AND uts.store_id = s.id))::text AS user_count
        FROM stores s
        JOIN business_types bt ON bt.id = s.business_type_id
        LEFT JOIN store_settings cfg ON cfg.store_id = s.id
        LEFT JOIN price_lists pl ON pl.id = cfg.default_price_list_id
        LEFT JOIN taxes t ON t.id = cfg.default_tax_id
        LEFT JOIN payment_methods pm ON pm.id = cfg.default_payment_method_id
       WHERE s.id = $1 AND s.uuid = $2::uuid AND s.deleted_at IS NULL`,
      [storeId, storeUuid],
    );

    if (!row) throw new NotFoundException('Esa tienda no existe.');

    return {
      uuid: text(row.uuid) ?? storeUuid,
      name: text(row.name) ?? '',
      legalName: text(row.legal_name),
      taxId: text(row.tax_id),
      email: text(row.email),
      phone: text(row.phone),
      address: text(row.address),
      currencyCode: text(row.currency_code) ?? 'NIO',
      timezone: text(row.timezone) ?? 'America/Managua',
      fiscalCountryCode: text(row.fiscal_country_code),
      taxEnabled: flag(row.tax_enabled),
      businessTypeName: text(row.business_type_name) ?? '',
      status: (text(row.status) ?? StoreStatus.ACTIVE) as StoreStatus,
      createdAt: new Date(text(row.created_at) ?? Date.now()),
      allowNegativeStock: flag(row.allow_negative_stock),
      allowCreditSales: flag(row.allow_credit_sales),
      defaultCreditLimit: Number(text(row.default_credit_limit) ?? 0),
      cashSessionPerUser: flag(row.cash_session_per_user),
      commissionEnabled: flag(row.commission_enabled),
      // Ante un valor que no reconocemos, la de siempre: una plantilla
      // retirada no puede dejar el mostrador en blanco.
      selectedTemplate: (Object.values(PosTemplate) as string[]).includes(
        text(row.selected_template) ?? '',
      )
        ? (text(row.selected_template) as PosTemplate)
        : PosTemplate.default_template,
      defaultPriceListName: text(row.price_list_name),
      defaultTaxName: text(row.tax_name),
      defaultPaymentMethodName: text(row.payment_method_name),
      salesCount: Number(text(row.sales_count) ?? 0),
      branchCount: Number(text(row.branch_count) ?? 0),
      userCount: Number(text(row.user_count) ?? 0),
    };
  }

  /**
   * Lo justo para el mostrador: la plantilla y el permiso de vender sin
   * existencia.
   *
   * Dos campos en una consulta en vez de reusar `find`: aquella hace cinco
   * subconsultas de recuento que al punto de venta no le sirven de nada, y esta
   * pantalla se abre con el cliente enfrente.
   */
  async posSettings(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<PosSettingsView> {
    const storeId = this.singleStoreId(scope);
    const [row] = await this.dataSource.query<Row[]>(
      `SELECT cfg.selected_template,
              coalesce(cfg.allow_negative_stock, false) AS allow_negative_stock
         FROM stores s
         LEFT JOIN store_settings cfg ON cfg.store_id = s.id
        WHERE s.id = $1 AND s.uuid = $2::uuid`,
      [storeId, storeUuid],
    );
    const valor = text(row?.selected_template) ?? '';
    return {
      selectedTemplate: (Object.values(PosTemplate) as string[]).includes(valor)
        ? (valor as PosTemplate)
        : PosTemplate.default_template,
      allowsNegativeStock: row?.allow_negative_stock === true,
    };
  }

  /** Solo la plantilla, para la pantalla de configuración. */
  async posTemplate(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<PosTemplate> {
    const { selectedTemplate } = await this.posSettings(scope, storeUuid);
    return selectedTemplate;
  }

  // ─── Los datos del negocio ────────────────────────────────────────────────

  async updateProfile(
    input: UpdateStoreProfileInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const repo = this.dataSource.getRepository(Store);
    const store = await repo.findOne({
      where: { id: storeId, uuid: input.storeUuid },
    });
    if (!store) throw new NotFoundException('Esa tienda no existe.');

    const changes: Array<{
      fieldName: string;
      oldValue: string;
      newValue: string;
    }> = [];

    // Los opcionales se distinguen entre "no vino" y "vino vacío": lo primero
    // deja el valor, lo segundo lo borra. Tratarlos igual haría que guardar el
    // formulario con un campo oculto sin tocar borrase el dato.
    const apply = (
      field: 'name' | 'legalName' | 'email' | 'phone' | 'address',
      raw: string | undefined,
      { required = false }: { required?: boolean } = {},
    ): void => {
      if (raw === undefined) return;
      const next = raw.trim();
      if (required && next.length === 0) {
        throw new BadRequestException('La tienda necesita un nombre.');
      }
      const value = next.length > 0 ? next : null;
      const before = store[field] ?? null;
      if (before === value) return;
      changes.push({
        fieldName: field,
        oldValue: before ?? '—',
        newValue: value ?? '—',
      });
      store[field] = (value ?? undefined) as never;
    };

    apply('name', input.name, { required: true });
    apply('legalName', input.legalName);
    const taxIdChange = resolveTaxIdChange(input.taxId, store.taxId);
    if (taxIdChange.changed) {
      changes.push({
        fieldName: 'taxId',
        oldValue: store.taxId ?? '—',
        newValue: taxIdChange.value ?? '—',
      });
      // `null` y no `undefined`: TypeORM omite `undefined` y vaciar no borraría.
      store.taxId = taxIdChange.value;
    }
    apply('email', input.email);
    apply('phone', input.phone);
    apply('address', input.address);

    if (changes.length === 0) {
      return { status: 'ok', uuid: store.uuid, message: 'Sin cambios.' };
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(Store).save(store);
      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'stores',
          entityId: store.uuid,
          description: `Cambió los datos de ${store.name}`,
          userId,
          storeId,
          request,
          changes,
        },
        manager,
      );
    });

    return {
      status: 'ok',
      uuid: store.uuid,
      message: this.describe(changes.length, 'Datos guardados'),
    };
  }

  // ─── La operación ─────────────────────────────────────────────────────────

  async updateSettings(
    input: UpdateStoreSettingsInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const store = await this.dataSource
      .getRepository(Store)
      .findOne({ where: { id: storeId, uuid: input.storeUuid } });
    if (!store) throw new NotFoundException('Esa tienda no existe.');

    const repo = this.dataSource.getRepository(StoreSetting);
    // La fila de ajustes la crea el alta, pero una tienda vieja podría no
    // tenerla: se crea al vuelo en vez de fallar y dejar la pantalla muerta.
    const settings =
      (await repo.findOne({ where: { storeId } })) ??
      repo.create({ uuid: uuidv4(), storeId });

    const changes: Array<{
      fieldName: string;
      oldValue: string;
      newValue: string;
    }> = [];

    const applyFlag = (
      field:
        | 'allowNegativeStock'
        | 'allowCreditSales'
        | 'cashSessionPerUser'
        | 'commissionEnabled',
    ): void => {
      const next = input[field];
      if (next === undefined) return;
      if (settings[field] === next) return;
      changes.push({
        fieldName: field,
        oldValue: settings[field] ? 'sí' : 'no',
        newValue: next ? 'sí' : 'no',
      });
      settings[field] = next;
    };

    applyFlag('allowNegativeStock');
    applyFlag('allowCreditSales');
    applyFlag('cashSessionPerUser');
    applyFlag('commissionEnabled');

    // El impuesto por defecto llega por uuid y se guarda por id, resuelto
    // **dentro de la tienda**: un uuid de otra no debe poder colarse.
    if (input.defaultTaxUuid !== undefined) {
      let nextId: number | null = null;
      let nombre = '—';
      if (input.defaultTaxUuid) {
        const [tax] = await this.dataSource.query<
          Array<{ id: string; name: string }>
        >(
          `SELECT id::text AS id, name FROM taxes
            WHERE uuid = $1::uuid AND store_id = $2 AND is_active = true`,
          [input.defaultTaxUuid, storeId],
        );
        if (!tax) {
          throw new BadRequestException(
            'Ese impuesto no existe en esta tienda, o está retirado.',
          );
        }
        nextId = Number(tax.id);
        nombre = tax.name;
      }
      if ((settings.defaultTaxId ?? null) !== nextId) {
        changes.push({
          fieldName: 'defaultTax',
          oldValue: settings.defaultTaxId ? String(settings.defaultTaxId) : '—',
          newValue: nombre,
        });
        settings.defaultTaxId = nextId ?? undefined;
      }
    }

    if (
      input.selectedTemplate !== undefined &&
      settings.selectedTemplate !== input.selectedTemplate
    ) {
      changes.push({
        fieldName: 'selectedTemplate',
        oldValue: settings.selectedTemplate ?? PosTemplate.default_template,
        newValue: input.selectedTemplate,
      });
      settings.selectedTemplate = input.selectedTemplate;
    }

    if (input.defaultCreditLimit !== undefined) {
      const before = Number(settings.defaultCreditLimit ?? 0);
      if (
        Math.round(before * 100) !== Math.round(input.defaultCreditLimit * 100)
      ) {
        changes.push({
          fieldName: 'defaultCreditLimit',
          oldValue: before.toFixed(2),
          newValue: input.defaultCreditLimit.toFixed(2),
        });
        settings.defaultCreditLimit = input.defaultCreditLimit;
      }
    }

    if (changes.length === 0) {
      return { status: 'ok', uuid: store.uuid, message: 'Sin cambios.' };
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(StoreSetting).save(settings);
      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'store_settings',
          entityId: store.uuid,
          description: `Cambió la operación de ${store.name}`,
          userId,
          storeId,
          request,
          changes,
        },
        manager,
      );
    });

    return {
      status: 'ok',
      uuid: store.uuid,
      message: this.describe(changes.length, 'Operación guardada'),
    };
  }

  /** "Operación guardada: 2 cambios" — decir cuántos evita el "¿se guardó?". */
  private describe(count: number, prefix: string): string {
    return count === 1
      ? `${prefix}: 1 cambio.`
      : `${prefix}: ${count} cambios.`;
  }

  private singleStoreId(scope: TenantScope): number {
    const [storeId] = scope.effectiveStoreIds;
    if (!storeId || scope.effectiveStoreIds.length > 1) {
      throw new BadRequestException(
        'Elegí una tienda para ver su configuración.',
      );
    }
    return storeId;
  }
}
