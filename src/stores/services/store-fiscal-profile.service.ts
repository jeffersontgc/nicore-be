import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { AuditWriterService } from '../../audit/services/audit-writer.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  AuditAction,
  FiscalRegime,
  TaxpayerPersonType,
  TaxpayerSize,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { isValidRuc } from '../../utils/ruc';
import { UpdateStoreFiscalProfileInput } from '../dto/update-store-fiscal-profile.input';
import { Store } from '../entities/store.entity';
import {
  effectivePmdRate,
  findFiscalIncoherence,
  isPmdExempt,
  todayInTimeZone,
} from '../fiscal/fiscal-profile.rules';
import type { StoreFiscalProfile } from '../fiscal/fiscal-profile.types';
import { StoreFiscalProfileView } from '../models/store-fiscal-profile-view';

interface ProfileRow {
  uuid: string;
  legal_name: string | null;
  tax_id: string | null;
  fiscal_regime: FiscalRegime | null;
  taxpayer_person_type: TaxpayerPersonType | null;
  taxpayer_size: TaxpayerSize;
  is_withholding_agent: boolean;
  municipality: string | null;
  operations_started_on: string | null;
  tax_enabled: boolean;
  timezone: string;
}

const EMPTY_VALUE = '—';

/**
 * El perfil fiscal de la tienda ante la DGI: leerlo, mantenerlo y exponerlo a
 * los módulos que dependen del régimen. Ver docs/taxes.md.
 *
 * `tax_enabled` sigue siendo de Nicore y lo único que lee el checkout; aquí
 * solo se lee para validar la coherencia (R3).
 */
@Injectable()
export class StoreFiscalProfileService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditWriterService,
  ) {}

  /** Punto de entrada para los módulos que necesitan el régimen. */
  async findByStoreId(storeId: number): Promise<StoreFiscalProfile> {
    const { profile } = await this.load(storeId);
    return profile;
  }

  async view(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<StoreFiscalProfileView> {
    const storeId = this.singleStoreId(scope);
    const { profile, uuid } = await this.load(storeId, storeUuid);
    const today = todayInTimeZone(profile.timezone);

    return {
      storeUuid: uuid,
      legalName: profile.legalName,
      taxId: profile.taxId,
      isTaxIdValid: profile.isTaxIdValid,
      fiscalRegime: profile.fiscalRegime,
      personType: profile.personType,
      taxpayerSize: profile.taxpayerSize,
      isWithholdingAgent: profile.isWithholdingAgent,
      municipality: profile.municipality,
      operationsStartedOn: profile.operationsStartedOn,
      taxEnabled: profile.taxEnabled,
      pmdRate: effectivePmdRate(profile, today),
      isPmdExempt:
        profile.fiscalRegime === FiscalRegime.GENERAL &&
        isPmdExempt(profile.operationsStartedOn, today),
      isComplete:
        profile.fiscalRegime !== null &&
        profile.personType !== null &&
        profile.isTaxIdValid,
    };
  }

  async update(
    input: UpdateStoreFiscalProfileInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      // La fila se bloquea y se lee DENTRO de la transacción: serializa con
      // `setPlatformStoreTaxEnabled` (que bloquea la misma fila) y evita
      // guardar una copia vieja que pise el régimen que puso Nicore.
      const store = await manager.getRepository(Store).findOne({
        where: { id: storeId, uuid: input.storeUuid },
        lock: { mode: 'pessimistic_write' },
      });
      if (!store) throw new NotFoundException('Esa tienda no existe.');

      const [settings] = await manager.query<Array<{ tax_enabled: boolean }>>(
        'SELECT tax_enabled FROM store_settings WHERE store_id = $1 LIMIT 1',
        [storeId],
      );
      const taxEnabled = settings?.tax_enabled === true;

      const changes = this.applyChanges(
        store,
        input,
        todayInTimeZone(store.timezone),
      );

      // La coherencia se evalúa sobre el estado final, haya cambiado lo que
      // haya cambiado: así una tienda que ya cobra IVA no puede quedar en cuota
      // fija ni tocando otro campo.
      const incoherence = findFiscalIncoherence({
        fiscalRegime: store.fiscalRegime ?? null,
        personType: store.taxpayerPersonType ?? null,
        taxpayerSize: store.taxpayerSize,
        isWithholdingAgent: store.isWithholdingAgent,
        taxEnabled,
      });
      if (incoherence) throw new BadRequestException(incoherence);

      if (changes.length === 0) {
        return { status: 'ok', uuid: store.uuid, message: 'Sin cambios.' };
      }

      await manager.getRepository(Store).save(store);
      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'stores',
          entityId: store.uuid,
          description: `Cambió el perfil fiscal de ${store.name}`,
          userId,
          storeId,
          request,
          changes,
        },
        manager,
      );

      return {
        status: 'ok',
        uuid: store.uuid,
        message:
          changes.length === 1
            ? 'Perfil fiscal guardado: 1 cambio.'
            : `Perfil fiscal guardado: ${changes.length} cambios.`,
      };
    });
  }

  /** Aplica a `store` lo que vino en el input y devuelve la lista de cambios. */
  private applyChanges(
    store: Store,
    input: UpdateStoreFiscalProfileInput,
    today: string,
  ): Array<{ fieldName: string; oldValue: string; newValue: string }> {
    const changes: Array<{
      fieldName: string;
      oldValue: string;
      newValue: string;
    }> = [];
    const track = (
      fieldName: string,
      before: string | null,
      after: string | null,
    ): void => {
      changes.push({
        fieldName,
        oldValue: before ?? EMPTY_VALUE,
        newValue: after ?? EMPTY_VALUE,
      });
    };

    if (
      input.fiscalRegime !== undefined &&
      input.fiscalRegime !== store.fiscalRegime
    ) {
      track('fiscalRegime', store.fiscalRegime ?? null, input.fiscalRegime);
      store.fiscalRegime = input.fiscalRegime;
    }
    if (
      input.personType !== undefined &&
      input.personType !== store.taxpayerPersonType
    ) {
      track('personType', store.taxpayerPersonType ?? null, input.personType);
      store.taxpayerPersonType = input.personType;
    }
    if (
      input.taxpayerSize !== undefined &&
      input.taxpayerSize !== store.taxpayerSize
    ) {
      track('taxpayerSize', store.taxpayerSize, input.taxpayerSize);
      store.taxpayerSize = input.taxpayerSize;
    }
    if (
      input.isWithholdingAgent !== undefined &&
      input.isWithholdingAgent !== store.isWithholdingAgent
    ) {
      track(
        'isWithholdingAgent',
        store.isWithholdingAgent ? 'sí' : 'no',
        input.isWithholdingAgent ? 'sí' : 'no',
      );
      store.isWithholdingAgent = input.isWithholdingAgent;
    }
    if (input.municipality !== undefined && input.municipality !== null) {
      const next = input.municipality.trim() || null;
      if (next !== (store.municipality ?? null)) {
        track('municipality', store.municipality ?? null, next);
        store.municipality = next;
      }
    }
    if (input.operationsStartedOn !== undefined) {
      const next = input.operationsStartedOn;
      if (next !== null && next > today) {
        throw new BadRequestException(
          'La fecha de inicio de operaciones no puede ser futura.',
        );
      }
      if (next !== (store.operationsStartedOn ?? null)) {
        track('operationsStartedOn', store.operationsStartedOn ?? null, next);
        store.operationsStartedOn = next;
      }
    }
    return changes;
  }

  private async load(
    storeId: number,
    storeUuid?: string,
  ): Promise<{ profile: StoreFiscalProfile; uuid: string }> {
    const params: unknown[] = [storeId];
    let uuidFilter = '';
    if (storeUuid) {
      params.push(storeUuid);
      uuidFilter = 'AND s.uuid = $2::uuid';
    }
    const [row] = await this.dataSource.query<ProfileRow[]>(
      `
      SELECT s.uuid::text AS uuid, s.legal_name, s.tax_id,
             s.fiscal_regime::text AS fiscal_regime,
             s.taxpayer_person_type::text AS taxpayer_person_type,
             s.taxpayer_size::text AS taxpayer_size,
             s.is_withholding_agent, s.municipality,
             to_char(s.operations_started_on, 'YYYY-MM-DD') AS operations_started_on,
             coalesce(cfg.tax_enabled, false) AS tax_enabled,
             s.timezone
        FROM stores s
        LEFT JOIN LATERAL (
          SELECT c.tax_enabled FROM store_settings c
           WHERE c.store_id = s.id LIMIT 1
        ) cfg ON TRUE
       WHERE s.id = $1 ${uuidFilter} AND s.deleted_at IS NULL`,
      params,
    );
    if (!row) throw new NotFoundException('Esa tienda no existe.');

    return {
      uuid: row.uuid,
      profile: {
        storeId,
        legalName: row.legal_name,
        taxId: row.tax_id,
        isTaxIdValid: row.tax_id !== null && isValidRuc(row.tax_id),
        fiscalRegime: row.fiscal_regime,
        personType: row.taxpayer_person_type,
        taxpayerSize: row.taxpayer_size,
        isWithholdingAgent: row.is_withholding_agent,
        municipality: row.municipality,
        operationsStartedOn: row.operations_started_on,
        taxEnabled: row.tax_enabled,
        timezone: row.timezone,
      },
    };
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
