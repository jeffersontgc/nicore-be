import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchAuditLogsArgs } from '../dto/fetch-audit-logs.args';
import { AuditLog } from '../entities/audit-log.entity';

/**
 * Servicio de auditoría. Expone consultas de solo lectura sobre los
 * registros de auditoría (listado paginado y detalle por uuid con cambios).
 */
@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogsRepo: Repository<AuditLog>,
  ) {}

  /**
   * Lista registros de auditoría con paginación estándar, búsqueda por tipo
   * de entidad o descripción y filtros por acción, actor y entidad afectada.
   */
  async findAll(scope: TenantScope, args: FetchAuditLogsArgs) {
    const { page, take, search, action, actorType, entityType, entityId } =
      args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera. `store_id` es
    // nullable, así que los registros globales del sistema (sin tienda) quedan
    // fuera del listado: no pertenecen a ningún negocio y no deben verse desde
    // uno concreto.
    const baseWhere: FindOptionsWhere<AuditLog> = {
      storeId: In(scope.effectiveStoreIds),
      ...(action && { action }),
      ...(actorType && { actorType }),
      ...(entityType && { entityType }),
      ...(entityId && { entityId }),
    };

    const where = search
      ? [
          { ...baseWhere, entityType: ILike(`%${search}%`) },
          { ...baseWhere, description: ILike(`%${search}%`) },
        ]
      : baseWhere;

    const [data, total] = await this.auditLogsRepo.findAndCount({
      where,
      skip,
      take,
      order: { createdAt: 'DESC' },
    });

    const lastPage = Math.ceil(total / take);
    return {
      data,
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /**
   * Obtiene un registro de auditoría por su uuid, incluyendo el detalle de
   * cambios campo a campo y sus relaciones directas.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así un
   * registro de otra tienda devuelve "no encontrado" en lugar de revelar que
   * existe pero no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<AuditLog> {
    const auditLog = await this.auditLogsRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: { store: true, storeBranch: true, user: true, changes: true },
    });
    if (!auditLog) {
      throw new NotFoundException(
        `Registro de auditoría ${uuid} no encontrado`,
      );
    }
    return auditLog;
  }
}
