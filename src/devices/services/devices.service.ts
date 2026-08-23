import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { AuditWriterService } from '../../audit/services/audit-writer.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import {
  AuditAction,
  DeviceKind,
  DeviceReportStatus,
  DeviceSupportStatus,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import {
  ReportDeviceInput,
  ResolveDeviceReportInput,
  SaveDeviceModelInput,
  SaveStoreDeviceInput,
} from '../dto/device.input';
import { DeviceModel } from '../entities/device-model.entity';
import { DeviceReport } from '../entities/device-report.entity';
import { StoreDevice } from '../entities/store-device.entity';

/**
 * Los aparatos del mostrador.
 *
 * Este servicio **no habla con ningún aparato** y no puede: emparejar por
 * Bluetooth o abrir un puerto USB lo hace el proceso nativo, no un servidor
 * web. Lo que guarda es **qué hay y qué pasó**, que es lo que sobrevive a que
 * la aplicación cambie de envoltorio.
 *
 * Ver docs/devices.md.
 */
@Injectable()
export class DevicesService {
  constructor(
    @InjectRepository(DeviceModel)
    private readonly models: Repository<DeviceModel>,
    @InjectRepository(StoreDevice)
    private readonly devices: Repository<StoreDevice>,
    @InjectRepository(DeviceReport)
    private readonly reports: Repository<DeviceReport>,
    private readonly audit: AuditWriterService,
    private readonly dataSource: DataSource,
  ) {}

  // ─── El catálogo, que lee cualquiera ──────────────────────────────────────

  /**
   * El catálogo de hardware.
   *
   * Lo lee la tienda para elegir su model al emparejar, así que **no** se
   * filtra por inquilino: es el mismo para all.
   *
   * El filtro se hace en memoria y no en SQL a propósito: son decenas de filas,
   * no miles, y bajarlas cuesta menos que armar un `where` dinámico con
   * `unnest` sobre los patrones. Si algún día son miles, esto vuelve a SQL.
   *
   * Por defecto se esconde lo que no se soporta: ofrecer un modelo que sabemos
   * que no funciona es invitar a perder la tarde. El console sí los pide all.
   */
  async catalog(args: {
    kind?: DeviceKind;
    search?: string;
    includeUnsupported?: boolean;
  }): Promise<DeviceModel[]> {
    const all = await this.models.find({
      order: { kind: 'ASC', make: 'ASC', model: 'ASC' },
    });
    const text = args.search?.trim().toLowerCase() ?? '';

    return all.filter((row) => {
      if (args.kind && row.kind !== args.kind) return false;
      if (
        !args.includeUnsupported &&
        row.supportStatus === DeviceSupportStatus.UNSUPPORTED
      ) {
        return false;
      }
      if (!text) return true;
      return (
        row.make.toLowerCase().includes(text) ||
        row.model.toLowerCase().includes(text) ||
        row.matchPatterns.some((p) => p.toLowerCase().includes(text))
      );
    });
  }

  /**
   * Qué model del catálogo se parece a lo que encontró el sistema.
   *
   * Recibe lo que el puente nativo vio —el nombre que anuncia el aparato, su
   * `VID:PID`— y devuelve los candidatos. Es lo que convierte «emparejar» en
   * elegir de una lista corta, en vez de escribir la marca a mano.
   *
   * Se compara **en minúsculas y por contenido en los dos sentidos**, porque
   * los aparatos anuncian su nombre con espacios, guiones y mayúsculas al gusto
   * del fabricante: el patrón `XP-80` tiene que casar con `XP-80C Printer` y
   * también al revés.
   */
  async identify(hints: string[]): Promise<DeviceModel[]> {
    const hintList = hints
      .map((h) => h.trim().toLowerCase())
      .filter((h) => h.length >= 3);
    if (hintList.length === 0) return [];

    const all = await this.models.find();
    return all
      .filter((model) =>
        model.matchPatterns.some((patron) => {
          const p = patron.trim().toLowerCase();
          return (
            p.length >= 3 &&
            hintList.some((pista) => pista.includes(p) || p.includes(pista))
          );
        }),
      )
      .sort((a, b) => a.supportStatus.localeCompare(b.supportStatus));
  }

  // ─── Los aparatos de la tienda ────────────────────────────────────────────

  async storeDevices(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<StoreDevice[]> {
    const storeId = await this.storeId(scope, storeUuid);
    return this.devices.find({
      where: { storeId },
      relations: { deviceModel: true },
      order: { kind: 'ASC', isDefault: 'DESC', name: 'ASC' },
    });
  }

  async saveDevice(
    input: SaveStoreDeviceInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, input.storeUuid);

    const branchId = input.branchUuid
      ? await this.branchId(storeId, input.branchUuid)
      : null;
    const modelId = input.deviceModelUuid
      ? await this.modelId(input.deviceModelUuid)
      : null;

    const existing = input.uuid
      ? await this.devices.findOne({ where: { uuid: input.uuid, storeId } })
      : null;
    if (input.uuid && !existing) {
      throw new BadRequestException('Ese aparato no existe en esta tienda.');
    }

    const device =
      existing ??
      this.devices.create({ uuid: uuidv4(), storeId, createdBy: userId });

    /*
     * Al corregir, solo se toca lo que vino.
     *
     * Antes se asignaba todo, así que editar el nombre sin reenviar el
     * identificador le borraba la MAC al aparato y dejaba de poder
     * encontrarse. Un campo omitido significa «no lo cambies», no «bórralo»:
     * lo contrario convierte cualquier edición parcial en pérdida de datos.
     */
    device.kind = input.kind;
    device.connection = input.connection;
    device.name = input.name.trim();
    if (input.branchUuid !== undefined) device.storeBranchId = branchId;
    if (input.deviceModelUuid !== undefined) device.deviceModelId = modelId;
    if (input.identifier !== undefined) {
      device.identifier = input.identifier.trim() || null;
    }
    if (input.isActive !== undefined) device.isActive = input.isActive;
    if (input.paperWidthMm !== undefined) {
      const previousSettings =
        typeof device.settings === 'object' && device.settings !== null
          ? (device.settings as Record<string, unknown>)
          : {};
      device.settings = {
        ...previousSettings,
        paperWidthMm: input.paperWidthMm,
      };
    }

    /*
     * El predeterminado se resuelve dentro de la misma transacción.
     *
     * Hay un índice único parcial que impide dos predeterminados del mismo tipo
     * en la misma sucursal, así que hay que bajar el anterior **antes** de
     * subir este. Fuera de una transacción, un fallo a medias dejaría a la
     * tienda sin ninguno.
     */
    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(StoreDevice);

      if (input.isDefault) {
        await repo
          .createQueryBuilder()
          .update(StoreDevice)
          .set({ isDefault: false })
          .where('store_id = :storeId', { storeId })
          .andWhere('kind = :kind', { kind: input.kind })
          .andWhere(
            branchId === null
              ? 'store_branch_id IS NULL'
              : 'store_branch_id = :branchId',
            branchId === null ? {} : { branchId },
          )
          .execute();
        device.isDefault = true;
      } else if (!existing) {
        /*
         * El primero de su tipo queda como predeterminado sin pedirlo: es lo
         * que espera quien acaba de enchufar su única impresora, y ahorra un
         * paso que solo se entiende cuando hay dos.
         */
        const howMany = await repo.count({
          where: { storeId, kind: input.kind, isActive: true },
        });
        device.isDefault = howMany === 0;
      }

      await repo.save(device);
    });

    await this.audit.record({
      action: existing ? AuditAction.UPDATE : AuditAction.CREATE,
      entityType: 'store_devices',
      entityId: device.uuid,
      description: existing
        ? `Cambió el aparato ${device.name}`
        : `Emparejó ${device.name}`,
      storeId,
      userId,
      request,
    });

    return {
      status: 'ok',
      uuid: device.uuid,
      message: existing ? 'Aparato actualizado.' : 'Aparato emparejado.',
    };
  }

  async removeDevice(
    scope: TenantScope,
    storeUuid: string,
    uuid: string,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, storeUuid);
    const device = await this.devices.findOne({ where: { uuid, storeId } });
    if (!device) throw new BadRequestException('Ese aparato no existe.');

    /*
     * Se desactiva, no se borra.
     *
     * Los reportes apuntan a él, y un reporte que dejara de decir de qué
     * aparato hablaba no sirve para trabajar el soporte.
     */
    device.isActive = false;
    device.isDefault = false;
    await this.devices.save(device);

    await this.audit.record({
      action: AuditAction.UPDATE,
      entityType: 'store_devices',
      entityId: device.uuid,
      description: `Quitó el aparato ${device.name}`,
      storeId,
      userId,
      request,
    });
    return { status: 'ok', uuid, message: 'Aparato quitado de la lista.' };
  }

  /**
   * Guarda el resultado de una prueba.
   *
   * La prueba la hace el puente nativo —imprimir una línea, leer un código—;
   * acá solo queda el rastro. Sirve para dos cosas: que la pantalla diga
   * «funcionó a las 3:40» sin volver a probar, y que un reporte posterior lleve
   * el último error de verdad y no lo que el dueño recuerde.
   */
  async recordProbe(
    scope: TenantScope,
    storeUuid: string,
    uuid: string,
    ok: boolean,
    error?: string,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, storeUuid);
    const device = await this.devices.findOne({ where: { uuid, storeId } });
    if (!device) throw new BadRequestException('Ese aparato no existe.');

    if (ok) device.lastSeenAt = new Date();
    device.lastError = ok
      ? null
      : (error?.slice(0, 2000) ?? 'No respondió a la prueba.');
    await this.devices.save(device);

    return {
      status: ok ? 'ok' : 'error',
      uuid,
      message: ok
        ? 'El aparato respondió.'
        : (device.lastError ?? 'No respondió.'),
    };
  }

  // ─── Los reportes ─────────────────────────────────────────────────────────

  async report(
    input: ReportDeviceInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, input.storeUuid);

    const device = input.storeDeviceUuid
      ? await this.devices.findOne({
          where: { uuid: input.storeDeviceUuid, storeId },
          relations: { deviceModel: true },
        })
      : null;

    const model = input.deviceModelUuid
      ? await this.models.findOne({ where: { uuid: input.deviceModelUuid } })
      : (device?.deviceModel ?? null);

    const report = this.reports.create({
      uuid: uuidv4(),
      storeId,
      storeDeviceId: device?.id ?? null,
      deviceModelId: model?.id ?? null,
      kind: input.kind,
      connection: input.connection,
      // Se copian: el reporte tiene que seguir en pie aunque el aparato se
      // quite de la lista mañana.
      make: input.make?.trim() || model?.make || null,
      model: input.model?.trim() || model?.model || null,
      identifier: input.identifier?.trim() || device?.identifier || null,
      symptom: input.symptom.trim(),
      diagnostics: {
        lastError: device?.lastError ?? null,
        lastSeenAt: device?.lastSeenAt ?? null,
        reportedFrom: request?.userAgent ?? null,
      },
      status: DeviceReportStatus.OPEN,
      reportedBy: userId,
    });
    await this.reports.save(report);

    await this.audit.record({
      action: AuditAction.CREATE,
      entityType: 'device_reports',
      entityId: report.uuid,
      description:
        `Reportó un problema con ${report.make ?? 'un aparato'} ${report.model ?? ''}`.trim(),
      storeId,
      userId,
      request,
    });

    return {
      status: 'ok',
      uuid: report.uuid,
      message:
        'Reporte enviado. Lo vamos a revisar y te avisamos cuando haya soporte.',
    };
  }

  /** Los reportes de esta tienda, para que el dueño vea en qué van. */
  async storeReports(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<DeviceReport[]> {
    const storeId = await this.storeId(scope, storeUuid);
    return this.reports.find({
      where: { storeId },
      order: { id: 'DESC' },
      take: 50,
    });
  }

  // ─── El lado del súper administrador ──────────────────────────────────────

  async allReports(status?: DeviceReportStatus): Promise<DeviceReport[]> {
    return this.reports.find({
      where: status ? { status } : {},
      order: { status: 'ASC', id: 'DESC' },
      take: 200,
    });
  }

  async resolveReport(
    input: ResolveDeviceReportInput,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const report = await this.reports.findOne({ where: { uuid: input.uuid } });
    if (!report) throw new BadRequestException('Ese reporte no existe.');

    const closes =
      input.status === DeviceReportStatus.RESOLVED ||
      input.status === DeviceReportStatus.DECLINED;

    /*
     * Cerrar pide nota, mover no.
     *
     * Quien abrió el reporte tiene que poder leer en qué quedó. Un «no se va a
     * soportar» sin motivo es lo que hace que la siguiente vez no reporten
     * nada y se compren otra máquina.
     */
    if (closes && !input.notes?.trim()) {
      throw new BadRequestException(
        'Para cerrar un reporte hace falta una nota: quien lo abrió tiene que saber en qué quedó.',
      );
    }

    report.status = input.status;
    report.resolutionNotes = input.notes?.trim() ?? report.resolutionNotes;
    report.resolvedBy = closes ? userId : null;
    report.resolvedAt = closes ? new Date() : null;
    await this.reports.save(report);

    await this.audit.record({
      action: AuditAction.UPDATE,
      entityType: 'device_reports',
      entityId: report.uuid,
      description: `Movió a ${input.status} el reporte de ${report.make ?? 'un aparato'}`,
      storeId: report.storeId,
      userId,
      request,
    });

    return {
      status: 'ok',
      uuid: report.uuid,
      message: 'Reporte actualizado.',
    };
  }

  async saveModel(
    input: SaveDeviceModelInput,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const existing = input.uuid
      ? await this.models.findOne({ where: { uuid: input.uuid } })
      : null;
    if (input.uuid && !existing) {
      throw new BadRequestException('Ese modelo no existe.');
    }

    const model = existing ?? this.models.create({ uuid: uuidv4() });
    model.kind = input.kind;
    model.connection = input.connection;
    model.protocol = input.protocol;
    model.make = input.make.trim();
    model.model = input.model.trim();
    model.supportStatus = input.supportStatus;
    model.paperWidthMm = input.paperWidthMm ?? null;
    model.matchPatterns = (input.matchPatterns ?? [])
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    model.notes = input.notes?.trim() || null;

    await this.models.save(model);

    await this.audit.record({
      action: existing ? AuditAction.UPDATE : AuditAction.CREATE,
      entityType: 'device_models',
      entityId: model.uuid,
      description: `${existing ? 'Cambió' : 'Añadió'} ${model.make} ${model.model} en el catálogo`,
      userId,
      request,
    });

    return {
      status: 'ok',
      uuid: model.uuid,
      message: existing ? 'Modelo actualizado.' : 'Modelo añadido al catálogo.',
    };
  }

  // ─── Ayudantes ────────────────────────────────────────────────────────────

  /**
   * El id interno de la tienda, comprobando el uuid contra el alcance.
   *
   * El alcance decide, no el argumento: el uuid solo confirma que se habla de
   * la tienda que el token permite.
   */
  private async storeId(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<number> {
    const [id] = scope.effectiveStoreIds;
    if (!id || scope.effectiveStoreIds.length > 1) {
      throw new BadRequestException('Elegí una tienda.');
    }
    const [row] = await this.dataSource.query<Array<{ id: string }>>(
      `SELECT id::text AS id FROM stores
        WHERE id = $1 AND uuid = $2::uuid AND deleted_at IS NULL`,
      [id, storeUuid],
    );
    if (!row) throw new BadRequestException('Esa tienda no existe.');
    return Number(row.id);
  }

  private async branchId(storeId: number, uuid: string): Promise<number> {
    const [row] = await this.dataSource.query<Array<{ id: string }>>(
      `SELECT id::text AS id FROM store_branches
        WHERE store_id = $1 AND uuid = $2::uuid`,
      [storeId, uuid],
    );
    if (!row) throw new BadRequestException('Esa sucursal no existe.');
    return Number(row.id);
  }

  private async modelId(uuid: string): Promise<number> {
    const model = await this.models.findOne({ where: { uuid } });
    if (!model) throw new BadRequestException('Ese modelo no existe.');
    return model.id;
  }
}
