import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In } from 'typeorm';

import { AuditWriterService } from '../../audit/services/audit-writer.service';
import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { BusinessType } from '../../stores/entities/business-type.entity';
import { AuditAction } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { BusinessTypeModule } from '../entities/business-type-module.entity';
import { Module as ModuleEntity } from '../entities/module.entity';
import {
  SetBusinessTypeActiveInput,
  SetBusinessTypeModulesInput,
  SetModuleActiveInput,
} from '../dto/platform-catalogs.input';
import {
  BusinessTypeModuleRow,
  PlatformBusinessTypeRow,
  PlatformModuleRow,
} from '../models/platform-catalogs';

/** Fila cruda del catálogo de módulos. */
interface ModuleRow {
  uuid: string;
  code: string;
  name: string;
  description: string | null;
  is_core: boolean;
  is_active: boolean;
  sort_order: number;
  store_count: string;
  business_type_count: string;
}

/** Fila cruda del catálogo de giros. */
interface BusinessTypeRow {
  uuid: string;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  store_count: string;
}

/**
 * Los catálogos que definen el producto: qué módulos existen y qué trae cada
 * giro.
 *
 * Se tocan casi nunca —son estructura, no negociación— y por eso viven aparte
 * de Planes, que sí se mueve al vender (`docs/plans-and-billing.md`).
 */
@Injectable()
export class PlatformCatalogsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditWriterService,
  ) {}

  /**
   * Los módulos del sistema, con cuántas tiendas y giros los usan.
   *
   * Los conteos van como subconsultas laterales y no como `JOIN`: unir las dos
   * tablas a la vez multiplicaría las filas y ambos números saldrían inflados.
   */
  async findModules(): Promise<PlatformModuleRow[]> {
    const rows: ModuleRow[] = await this.dataSource.query(`
      SELECT m.uuid, m.code, m.name, m.description, m.is_core, m.is_active,
             m.sort_order,
             COALESCE(st.total, 0) AS store_count,
             COALESCE(bt.total, 0) AS business_type_count
        FROM modules m
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS total
            FROM store_modules sm
           WHERE sm.module_id = m.id AND sm.is_enabled = true
        ) st ON TRUE
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS total
            FROM business_type_modules btm
           WHERE btm.module_id = m.id
        ) bt ON TRUE
       ORDER BY m.sort_order, m.name
    `);

    return rows.map((r) => ({
      uuid: r.uuid,
      code: r.code,
      name: r.name,
      description: r.description,
      isCore: r.is_core,
      isActive: r.is_active,
      sortOrder: r.sort_order,
      storeCount: Number(r.store_count),
      businessTypeCount: Number(r.business_type_count),
    }));
  }

  /**
   * Los giros con su plantilla.
   *
   * Cada giro devuelve **todos** los módulos marcando cuáles trae, no solo los
   * incluidos: la pantalla es una lista de casillas, y con solo los incluidos
   * habría que cruzar dos consultas en el cliente para saber qué falta.
   *
   * Son seis giros y diecisiete módulos: se resuelve con dos consultas y se
   * cruza en memoria, que a este tamaño es más simple y más rápido que un
   * `LEFT JOIN` con agregación de JSON.
   */
  async findBusinessTypes(): Promise<PlatformBusinessTypeRow[]> {
    const tipos: BusinessTypeRow[] = await this.dataSource.query(`
      SELECT bt.uuid, bt.code, bt.name, bt.description, bt.is_active,
             COALESCE(s.total, 0) AS store_count
        FROM business_types bt
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS total
            FROM stores s
           WHERE s.business_type_id = bt.id AND s.deleted_at IS NULL
        ) s ON TRUE
       ORDER BY bt.name
    `);

    const plantillas: { business_type_uuid: string; module_code: string }[] =
      await this.dataSource.query(`
        SELECT bt.uuid AS business_type_uuid, m.code AS module_code
          FROM business_type_modules btm
          JOIN business_types bt ON bt.id = btm.business_type_id
          JOIN modules m ON m.id = btm.module_id
      `);

    const modulos = await this.findModules();

    return tipos.map((t) => {
      const incluidos = new Set(
        plantillas
          .filter((p) => p.business_type_uuid === t.uuid)
          .map((p) => p.module_code),
      );

      const modules: BusinessTypeModuleRow[] = modulos.map((m) => ({
        moduleUuid: m.uuid,
        code: m.code,
        name: m.name,
        isCore: m.isCore,
        // Los `is_core` van siempre: no se apagan nunca, así que mostrarlos
        // como opcionales sería ofrecer una decisión que no existe.
        included: m.isCore || incluidos.has(m.code),
      }));

      return {
        uuid: t.uuid,
        code: t.code,
        name: t.name,
        description: t.description,
        isActive: t.is_active,
        storeCount: Number(t.store_count),
        moduleCount: modules.filter((m) => m.included).length,
        modules,
      };
    });
  }

  /**
   * Reemplaza la plantilla de un giro.
   *
   * Borra e inserta dentro de una transacción: dejar la tabla vacía a mitad de
   * camino significaría que un alta simultánea crearía una tienda sin módulos.
   */
  async setBusinessTypeModules(
    input: SetBusinessTypeModulesInput,
    changedByUserId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const tipo = await manager
        .getRepository(BusinessType)
        .findOne({ where: { uuid: input.businessTypeUuid } });
      if (!tipo) {
        throw new NotFoundException(
          `Tipo de negocio ${input.businessTypeUuid} no encontrado`,
        );
      }

      const modulos = input.moduleCodes.length
        ? await manager
            .getRepository(ModuleEntity)
            .find({ where: { code: In(input.moduleCodes) } })
        : [];

      if (modulos.length !== input.moduleCodes.length) {
        const encontrados = new Set(modulos.map((m) => m.code));
        const faltan = input.moduleCodes.filter((c) => !encontrados.has(c));
        throw new BadRequestException(
          `Estos módulos no existen: ${faltan.join(', ')}`,
        );
      }

      // Se leen antes de borrar para poder guardar el diff: sin el valor
      // anterior, la auditoría dice que algo cambió pero no desde qué.
      const anteriores: { code: string }[] = await manager.query(
        `SELECT m.code FROM business_type_modules btm
           JOIN modules m ON m.id = btm.module_id
          WHERE btm.business_type_id = $1 ORDER BY m.code`,
        [tipo.id],
      );
      const previos = anteriores.map((a) => a.code);

      await manager
        .getRepository(BusinessTypeModule)
        .delete({ businessTypeId: tipo.id });

      if (modulos.length) {
        await manager.getRepository(BusinessTypeModule).save(
          modulos.map((m) =>
            manager.getRepository(BusinessTypeModule).create({
              businessTypeId: tipo.id,
              moduleId: m.id,
            }),
          ),
        );
      }

      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'business_type_modules',
          entityId: tipo.uuid,
          description: `Cambió la plantilla de ${tipo.name}`,
          userId: changedByUserId,
          request,
          changes: [
            {
              fieldName: 'modules',
              oldValue: previos.join(', ') || '(ninguno)',
              newValue: input.moduleCodes.join(', ') || '(ninguno)',
            },
          ],
        },
        manager,
      );

      return {
        status: 'ok',
        uuid: tipo.uuid,
        message: `La plantilla de ${tipo.name} quedó con ${modulos.length} módulos`,
      };
    });
  }

  /** Enciende o apaga un módulo del catálogo. */
  async setModuleActive(input: SetModuleActiveInput): Promise<SuccessResponse> {
    const modulo = await this.dataSource
      .getRepository(ModuleEntity)
      .findOne({ where: { code: input.code } });
    if (!modulo) {
      throw new NotFoundException(`Módulo ${input.code} no encontrado`);
    }

    // Un `is_core` apagado dejaría tiendas sin usuarios ni configuración: no
    // es una preferencia, es la base sobre la que corre todo lo demás.
    if (modulo.isCore && !input.isActive) {
      throw new BadRequestException(
        `${modulo.name} es un módulo base y no se puede apagar`,
      );
    }

    await this.dataSource
      .getRepository(ModuleEntity)
      .update(modulo.id, { isActive: input.isActive });

    return {
      status: 'ok',
      uuid: modulo.uuid,
      message: input.isActive
        ? `${modulo.name} queda disponible`
        : `${modulo.name} deja de ofrecerse en altas nuevas`,
    };
  }

  /** Enciende o apaga un giro para las altas nuevas. */
  async setBusinessTypeActive(
    input: SetBusinessTypeActiveInput,
  ): Promise<SuccessResponse> {
    const tipo = await this.dataSource
      .getRepository(BusinessType)
      .findOne({ where: { uuid: input.uuid } });
    if (!tipo) {
      throw new NotFoundException(
        `Tipo de negocio ${input.uuid} no encontrado`,
      );
    }

    await this.dataSource
      .getRepository(BusinessType)
      .update(tipo.id, { isActive: input.isActive });

    return {
      status: 'ok',
      uuid: tipo.uuid,
      message: input.isActive
        ? `${tipo.name} vuelve a ofrecerse`
        : `${tipo.name} deja de ofrecerse en altas nuevas`,
    };
  }
}
