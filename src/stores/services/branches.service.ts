import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Not, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { AuditWriterService } from '../../audit/services/audit-writer.service';
import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { AuditAction, BranchStatus } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { PriceList } from '../../products/entities/price-list.entity';
import { Tax } from '../../products/entities/tax.entity';
import { PaymentMethod } from '../../sales/entities/payment-method.entity';
import { BranchSetting } from '../entities/branch-setting.entity';
import { Store } from '../entities/store.entity';
import { StoreBranch } from '../entities/store-branch.entity';
import {
  CreateBranchInput,
  SetBranchStatusInput,
  SetMainBranchInput,
  UpdateBranchInput,
  UpdateBranchSettingsInput,
} from '../dto/branch.input';

/**
 * Alta, edición y configuración de sucursales.
 *
 * Va aparte de `StoresService` —que solo consulta— porque aquí están las
 * reglas que impiden dejar la tienda en un estado imposible. Son cuatro, y
 * ninguna la puede garantizar la base de datos sola:
 *
 * 1. **Siempre hay exactamente una casa matriz.** Es a donde caen los
 *    documentos que no dicen sucursal.
 * 2. **La casa matriz no se cierra.** Cerrarla dejaría a la tienda sin sitio
 *    por defecto; primero hay que nombrar otra.
 * 3. **No se cierra la última sucursal activa.** Una tienda sin sucursal
 *    abierta no puede vender, y desde la interfaz parecería un fallo.
 * 4. **El código es único dentro de la tienda.** Lo llevan las secuencias de
 *    documentos: dos sucursales con el mismo código emiten facturas que
 *    colisionan.
 */
@Injectable()
export class BranchesService {
  constructor(
    @InjectRepository(StoreBranch)
    private readonly branchesRepo: Repository<StoreBranch>,
    @InjectRepository(Store)
    private readonly storesRepo: Repository<Store>,
    @InjectRepository(BranchSetting)
    private readonly settingsRepo: Repository<BranchSetting>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditWriterService,
  ) {}

  // ─── Consulta ───────────────────────────────────────────────────────────────

  /** Sucursales de la tienda en alcance, con su configuración. */
  findAll(scope: TenantScope): Promise<StoreBranch[]> {
    return this.branchesRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      relations: { settings: true },
      // La casa matriz primero, y el resto por nombre: es el orden en que la
      // gente las nombra, no el de creación.
      order: { isMain: 'DESC', name: 'ASC' },
    });
  }

  async findOne(scope: TenantScope, uuid: string): Promise<StoreBranch> {
    const branch = await this.branchesRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: { settings: true },
    });
    if (!branch) throw new NotFoundException(`Sucursal ${uuid} no encontrada`);
    return branch;
  }

  // ─── Alta ───────────────────────────────────────────────────────────────────

  async create(
    input: CreateBranchInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const store = await this.storesRepo.findOne({
      where: { uuid: input.storeUuid, id: In(scope.effectiveStoreIds) },
    });
    if (!store) {
      throw new NotFoundException(`Tienda ${input.storeUuid} no encontrada`);
    }

    const code = input.code.trim().toUpperCase();
    await this.assertCodeIsFree(store.id, code);

    // Sin sucursales todavía, la primera es la casa matriz por definición.
    const isFirst =
      (await this.branchesRepo.count({ where: { storeId: store.id } })) === 0;

    const uuid = uuidv4();

    await this.dataSource.transaction(async (manager) => {
      const branch = await manager.getRepository(StoreBranch).save(
        manager.getRepository(StoreBranch).create({
          uuid,
          storeId: store.id,
          name: input.name.trim(),
          code,
          address: input.address?.trim() || undefined,
          phone: input.phone?.trim() || undefined,
          status: BranchStatus.ACTIVE,
          isMain: isFirst,
        }),
      );

      // La configuración nace vacía a propósito: todo en `null` significa
      // "heredá lo de la tienda", que es lo correcto para una sucursal recién
      // abierta. Se crea igual la fila para no tener que distinguir después
      // entre "no configurada" y "configurada en herencia".
      await manager.getRepository(BranchSetting).save(
        manager.getRepository(BranchSetting).create({
          uuid: uuidv4(),
          storeBranchId: branch.id,
        }),
      );

      await this.audit.record(
        {
          action: AuditAction.CREATE,
          entityType: 'store_branches',
          entityId: uuid,
          description: `Abrió la sucursal ${branch.name} (${code})`,
          userId,
          storeId: store.id,
          request,
        },
        manager,
      );
    });

    return { status: 'ok', uuid, message: `Sucursal ${input.name} creada` };
  }

  // ─── Edición ────────────────────────────────────────────────────────────────

  async update(
    input: UpdateBranchInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const branch = await this.findOne(scope, input.uuid);

    const changes: Array<{
      fieldName: string;
      oldValue: string;
      newValue: string;
    }> = [];

    if (input.name !== undefined && input.name.trim() !== branch.name) {
      changes.push({
        fieldName: 'name',
        oldValue: branch.name,
        newValue: input.name.trim(),
      });
      branch.name = input.name.trim();
    }

    if (input.code !== undefined) {
      const code = input.code.trim().toUpperCase();
      if (code !== branch.code) {
        await this.assertCodeIsFree(branch.storeId, code, branch.id);
        changes.push({
          fieldName: 'code',
          oldValue: branch.code,
          newValue: code,
        });
        branch.code = code;
      }
    }

    if (input.address !== undefined) {
      const address = input.address.trim();
      changes.push({
        fieldName: 'address',
        oldValue: branch.address ?? '',
        newValue: address,
      });
      branch.address = address || undefined;
    }

    if (input.phone !== undefined) {
      const phone = input.phone.trim();
      changes.push({
        fieldName: 'phone',
        oldValue: branch.phone ?? '',
        newValue: phone,
      });
      branch.phone = phone || undefined;
    }

    if (changes.length === 0) {
      return { status: 'ok', uuid: input.uuid, message: 'Sin cambios' };
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(StoreBranch).save(branch);
      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'store_branches',
          entityId: branch.uuid,
          description: `Editó la sucursal ${branch.name}`,
          userId,
          storeId: branch.storeId,
          request,
          changes,
        },
        manager,
      );
    });

    return { status: 'ok', uuid: input.uuid, message: 'Sucursal actualizada' };
  }

  // ─── Abrir y cerrar ─────────────────────────────────────────────────────────

  async setStatus(
    input: SetBranchStatusInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const branch = await this.findOne(scope, input.uuid);
    const next = input.isActive ? BranchStatus.ACTIVE : BranchStatus.INACTIVE;

    if (branch.status === next) {
      return { status: 'ok', uuid: input.uuid, message: 'Sin cambios' };
    }

    if (!input.isActive) {
      // Regla 2: la casa matriz es el destino por defecto de todo documento
      // que no diga sucursal. Cerrarla deja a la tienda sin ese destino.
      if (branch.isMain) {
        throw new BadRequestException(
          'La casa matriz no se puede cerrar. Nombrá primero otra sucursal como casa matriz.',
        );
      }

      // Regla 3: sin ninguna sucursal abierta no se puede vender, y la
      // interfaz no tendría dónde poner una venta.
      const active = await this.branchesRepo.count({
        where: { storeId: branch.storeId, status: BranchStatus.ACTIVE },
      });
      if (active <= 1) {
        throw new BadRequestException(
          'Es la única sucursal abierta. Una tienda sin sucursales abiertas no puede vender.',
        );
      }
    }

    branch.status = next;

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(StoreBranch).save(branch);
      await this.audit.record(
        {
          action: AuditAction.STATUS_CHANGED,
          entityType: 'store_branches',
          entityId: branch.uuid,
          description: input.isActive
            ? `Reabrió la sucursal ${branch.name}`
            : `Cerró la sucursal ${branch.name}`,
          userId,
          storeId: branch.storeId,
          request,
        },
        manager,
      );
    });

    return {
      status: 'ok',
      uuid: input.uuid,
      message: input.isActive ? 'Sucursal reabierta' : 'Sucursal cerrada',
    };
  }

  // ─── Casa matriz ────────────────────────────────────────────────────────────

  /**
   * Nombra la casa matriz.
   *
   * El cambio va en una transacción con las dos escrituras juntas: quitar la
   * marca a la anterior y ponérsela a la nueva. Separadas, un fallo entre
   * ambas dejaría a la tienda sin ninguna casa matriz —o con dos—, que es
   * justo el estado que la regla 1 impide.
   */
  async setMain(
    input: SetMainBranchInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const branch = await this.findOne(scope, input.uuid);

    if (branch.isMain) {
      return {
        status: 'ok',
        uuid: input.uuid,
        message: 'Ya era la casa matriz',
      };
    }
    if (branch.status !== BranchStatus.ACTIVE) {
      throw new BadRequestException(
        'Una sucursal cerrada no puede ser la casa matriz. Reabrila primero.',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(StoreBranch);
      await repo.update(
        { storeId: branch.storeId, id: Not(branch.id) },
        { isMain: false },
      );
      await repo.update({ id: branch.id }, { isMain: true });

      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'store_branches',
          entityId: branch.uuid,
          description: `Nombró casa matriz a ${branch.name}`,
          userId,
          storeId: branch.storeId,
          request,
          changes: [
            { fieldName: 'isMain', oldValue: 'false', newValue: 'true' },
          ],
        },
        manager,
      );
    });

    return {
      status: 'ok',
      uuid: input.uuid,
      message: 'Casa matriz actualizada',
    };
  }

  // ─── Configuración ──────────────────────────────────────────────────────────

  /**
   * Guarda la configuración de la sucursal.
   *
   * Aquí hay **tres estados, no dos**, y confundirlos borra datos:
   *
   * - `undefined` → el campo no vino. No se toca.
   * - `null` → vino pidiendo heredar lo de la tienda.
   * - un valor → se fija en la sucursal.
   *
   * El discriminante es `undefined`, **no `'campo' in input`**. El input llega
   * como instancia de clase, y class-transformer declara *todas* las
   * propiedades del DTO aunque el cliente no las mande: `in` da `true` para
   * todas, así que usarlo convertía cada guardado parcial en un borrado de lo
   * demás. Costó un caso de prueba descubrirlo — poner una opción en herencia
   * dejaba las otras en herencia también.
   */
  async updateSettings(
    input: UpdateBranchSettingsInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const branch = await this.findOne(scope, input.branchUuid);

    const settings =
      (await this.settingsRepo.findOne({
        where: { storeBranchId: branch.id },
      })) ??
      this.settingsRepo.create({ uuid: uuidv4(), storeBranchId: branch.id });

    const changes: Array<{
      fieldName: string;
      oldValue: string;
      newValue: string;
    }> = [];

    const applyFlag = (
      field:
        | 'allowNegativeStock'
        | 'allowCreditSales'
        | 'commissionEnabled'
        | 'cashSessionPerUser',
    ): void => {
      if (input[field] === undefined) return;
      const next = input[field] ?? null;
      if (settings[field] === next) return;
      changes.push({
        fieldName: field,
        oldValue: String(settings[field] ?? 'hereda'),
        newValue: String(next ?? 'hereda'),
      });
      settings[field] = next as never;
    };

    applyFlag('allowNegativeStock');
    applyFlag('allowCreditSales');
    applyFlag('commissionEnabled');
    applyFlag('cashSessionPerUser');

    // Las referencias llegan por uuid y se guardan por id. Se resuelven dentro
    // del alcance: un uuid de otra tienda no debe poder colarse aquí.
    if (input.defaultPriceListUuid !== undefined) {
      settings.defaultPriceListId = await this.resolveRef(
        PriceList,
        input.defaultPriceListUuid,
        scope,
        'lista de precios',
      );
      changes.push({
        fieldName: 'defaultPriceList',
        oldValue: '—',
        newValue: input.defaultPriceListUuid ?? 'hereda',
      });
    }

    if (input.defaultTaxUuid !== undefined) {
      settings.defaultTaxId = await this.resolveRef(
        Tax,
        input.defaultTaxUuid,
        scope,
        'impuesto',
      );
      changes.push({
        fieldName: 'defaultTax',
        oldValue: '—',
        newValue: input.defaultTaxUuid ?? 'hereda',
      });
    }

    if (input.defaultPaymentMethodUuid !== undefined) {
      settings.defaultPaymentMethodId = await this.resolveRef(
        PaymentMethod,
        input.defaultPaymentMethodUuid,
        scope,
        'forma de cobro',
      );
      changes.push({
        fieldName: 'defaultPaymentMethod',
        oldValue: '—',
        newValue: input.defaultPaymentMethodUuid ?? 'hereda',
      });
    }

    if (
      input.currencyCode !== undefined &&
      settings.currencyCode !== input.currencyCode
    ) {
      changes.push({
        fieldName: 'currencyCode',
        oldValue: settings.currencyCode ?? 'hereda',
        newValue: input.currencyCode ?? 'hereda',
      });
      settings.currencyCode = input.currencyCode ?? undefined;
    }

    if (input.timezone !== undefined && settings.timezone !== input.timezone) {
      changes.push({
        fieldName: 'timezone',
        oldValue: settings.timezone ?? 'hereda',
        newValue: input.timezone ?? 'hereda',
      });
      settings.timezone = input.timezone ?? undefined;
    }

    if (changes.length === 0) {
      return { status: 'ok', uuid: branch.uuid, message: 'Sin cambios' };
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(BranchSetting).save(settings);
      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'branch_settings',
          entityId: branch.uuid,
          description: `Cambió la configuración de ${branch.name}`,
          userId,
          storeId: branch.storeId,
          request,
          changes,
        },
        manager,
      );
    });

    return {
      status: 'ok',
      uuid: branch.uuid,
      message: 'Configuración guardada',
    };
  }

  // ─── Helpers internos ───────────────────────────────────────────────────────

  private async assertCodeIsFree(
    storeId: number,
    code: string,
    exceptId?: number,
  ): Promise<void> {
    const taken = await this.branchesRepo.findOne({
      where: exceptId
        ? { storeId, code, id: Not(exceptId) }
        : { storeId, code },
    });
    if (taken) {
      throw new ConflictException(
        `Ya tenés una sucursal con el código ${code}. Los códigos identifican los documentos y no se pueden repetir.`,
      );
    }
  }

  /**
   * Convierte un uuid de catálogo en su id interno, comprobando que sea de una
   * tienda del alcance. `null` limpia la referencia y vuelve a heredar.
   */
  private async resolveRef(
    entity: typeof PriceList | typeof Tax | typeof PaymentMethod,
    uuid: string | null | undefined,
    scope: TenantScope,
    label: string,
  ): Promise<number | undefined> {
    if (!uuid) return undefined;

    const found = await this.dataSource.getRepository(entity).findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      select: { id: true },
    });
    if (!found) {
      throw new NotFoundException(`No se encontró la ${label} ${uuid}`);
    }
    return found.id;
  }
}
