import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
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
  async findAll(args: FetchAuditLogsArgs) {
    const { page, take, search, action, actorType, entityType, entityId } =
      args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<AuditLog> = {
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
   */
  async findOne(uuid: string): Promise<AuditLog> {
    const auditLog = await this.auditLogsRepo.findOne({
      where: { uuid },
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
