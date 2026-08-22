import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { AuditWriterService } from '../../audit/services/audit-writer.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { AuditAction } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { UpdateStoreBrandingInput } from '../dto/update-store-branding.input';
import { StoreBranding } from '../entities/store-branding.entity';

/** Los de la marca Nicore: una tienda sin personalizar se ve igual que hoy. */
const POR_DEFECTO = {
  primaryColor: '#4a3aff',
  buttonColor: '#4a3aff',
  fontFamily: 'geist',
  background: 'white',
} as const;

/**
 * La apariencia de la tienda: colores y tipografía.
 *
 * Un servicio para una sola cosa. No sabe de fiado, de turnos ni de impuestos:
 * lee y guarda tres campos de apariencia, y por eso puede llamarlo cualquier
 * pantalla en cada carga sin arrastrar medio dominio detrás.
 */
@Injectable()
export class StoreBrandingService {
  constructor(
    @InjectRepository(StoreBranding)
    private readonly repo: Repository<StoreBranding>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditWriterService,
  ) {}

  /**
   * La apariencia de la tienda, creándola si no existe.
   *
   * Se crea al vuelo y no se devuelve `null`: una tienda dada de alta antes de
   * esta funcionalidad —o creada por una ruta que no pasó por la migración— no
   * puede dejar la aplicación sin colores. Es más barato crear la fila que
   * enseñarle al frontend a vivir sin ella.
   */
  async find(scope: TenantScope, storeUuid: string): Promise<StoreBranding> {
    const storeId = await this.storeId(scope, storeUuid);

    const existente = await this.repo.findOne({ where: { storeId } });
    if (existente) return existente;

    return this.repo.save(
      this.repo.create({ uuid: uuidv4(), storeId, ...POR_DEFECTO }),
    );
  }

  async update(
    input: UpdateStoreBrandingInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, input.storeUuid);
    const branding = await this.find(scope, input.storeUuid);

    const cambios: Array<{
      fieldName: string;
      oldValue: string;
      newValue: string;
    }> = [];

    // Los colores se guardan en minúscula: `#FFFFFF` y `#ffffff` son el mismo
    // color, y dos textos distintos hacen que una comparación diga que cambió
    // algo que no cambió.
    const aplicar = (
      campo: 'primaryColor' | 'buttonColor' | 'fontFamily' | 'background',
      valor: string | undefined,
    ): void => {
      if (valor === undefined) return;
      const siguiente = valor.trim().toLowerCase();
      if (branding[campo] === siguiente) return;
      cambios.push({
        fieldName: campo,
        oldValue: branding[campo],
        newValue: siguiente,
      });
      branding[campo] = siguiente;
    };

    aplicar('primaryColor', input.primaryColor);
    aplicar('buttonColor', input.buttonColor);
    aplicar('fontFamily', input.fontFamily);
    aplicar('background', input.background);

    if (cambios.length === 0) {
      return { status: 'ok', uuid: branding.uuid, message: 'Sin cambios.' };
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(StoreBranding).save(branding);
      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'store_branding',
          entityId: branding.uuid,
          description: 'Cambió la apariencia de la tienda',
          userId,
          storeId,
          request,
          changes: cambios,
        },
        manager,
      );
    });

    return {
      status: 'ok',
      uuid: branding.uuid,
      message:
        cambios.length === 1
          ? 'Apariencia guardada: 1 cambio.'
          : `Apariencia guardada: ${cambios.length} cambios.`,
    };
  }

  /** Vuelve a los colores y la tipografía de Nicore. */
  async reset(
    scope: TenantScope,
    storeUuid: string,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.update({ storeUuid, ...POR_DEFECTO }, scope, userId, request);
  }

  /**
   * El id de la tienda, comprobado contra el alcance.
   *
   * `TenantGuard` ya verificó que el uuid es de quien pregunta; esto resuelve
   * el id interno sin volver a confiar en el argumento.
   */
  private async storeId(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<number> {
    const [id] = scope.effectiveStoreIds;
    if (!id || scope.effectiveStoreIds.length > 1) {
      throw new BadRequestException('Elegí una tienda para personalizarla.');
    }

    const [row] = await this.dataSource.query<Array<{ id: string }>>(
      `SELECT id::text AS id FROM stores
        WHERE id = $1 AND uuid = $2::uuid AND deleted_at IS NULL`,
      [id, storeUuid],
    );
    if (!row) throw new BadRequestException('Esa tienda no existe.');
    return Number(row.id);
  }
}
