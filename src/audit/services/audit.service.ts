import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  FindOptionsWhere,
  ILike,
  In,
  LessThanOrEqual,
  MoreThanOrEqual,
  Not,
  Repository,
} from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { AuditAction } from '../../utils/enums';
import { FetchAuditLogsArgs } from '../dto/fetch-audit-logs.args';
import { AuditLog } from '../entities/audit-log.entity';
import { AuditLogDetail, AuditNeighbourRow } from '../models/audit-detail';

/**
 * Servicio de auditoría. Expone consultas de solo lectura sobre los
 * registros de auditoría (listado paginado y detalle por uuid con cambios).
 */
/**
 * El nombre de quien hizo la acción, o `null`.
 *
 * Va suelto y no como método porque lo usan el detalle y sus vecinos, y no
 * depende del estado del servicio.
 */
const actorNameOf = (log: AuditLog): string | null => {
  const nombre = [log.user?.firstname, log.user?.lastname]
    .filter(Boolean)
    .join(' ')
    .trim();
  return nombre.length > 0 ? nombre : (log.user?.email ?? null);
};

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditLogsRepo: Repository<AuditLog>,
  ) {}

  /**
   * Lista registros de auditoría, paginados y filtrables.
   *
   * **Trae las relaciones.** Sin `user` y `storeBranch`, cada fila del listado
   * decía qué pasó pero no quién ni dónde — que son las dos primeras preguntas
   * de cualquier auditoría. El coste es un `JOIN` por página, no por fila.
   */
  async findAll(scope: TenantScope, args: FetchAuditLogsArgs) {
    const {
      page,
      take,
      search,
      action,
      actorType,
      entityType,
      entityId,
      userUuid,
      branchUuid,
      dateFrom,
      dateTo,
    } = args;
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
      ...(userUuid && { user: { uuid: userUuid } }),
      ...(branchUuid && { storeBranch: { uuid: branchUuid } }),
      ...this.dateRange(dateFrom, dateTo),
    };

    const where = search
      ? [
          { ...baseWhere, entityType: ILike(`%${search}%`) },
          { ...baseWhere, description: ILike(`%${search}%`) },
        ]
      : baseWhere;

    const [data, total] = await this.auditLogsRepo.findAndCount({
      where,
      relations: { user: true, storeBranch: true },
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
  /**
   * El detalle completo de un registro, para su pantalla.
   *
   * Va aparte de `findOne` porque contesta otra pregunta. `findOne` devuelve
   * **el registro**; esto devuelve el registro **y su vecindad**: lo demás que
   * se escribió en la misma petición, y lo que le ha pasado antes al mismo
   * objeto. Un registro suelto —«cambió store_settings, hace tres semanas»— no
   * le sirve a nadie; lo que se viene a buscar a auditoría es si eso pasó una
   * vez o cinco, y qué más se tocó de paso.
   *
   * Tres consultas y no una por toNeighbour: las dos listas se piden enteras y
   * acotadas, no fila a fila.
   */
  async findDetail(scope: TenantScope, uuid: string): Promise<AuditLogDetail> {
    // El alcance va en el `where` y no en una comprobación posterior: así un
    // registro de otra tienda contesta «no encontrado» en vez de revelar que
    // existe.
    const log = await this.auditLogsRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: { store: true, storeBranch: true, user: true, changes: true },
    });
    if (!log) {
      throw new NotFoundException(
        `Registro de auditoría ${uuid} no encontrado`,
      );
    }

    const toNeighbour = (fila: AuditLog): AuditNeighbourRow => ({
      uuid: fila.uuid,
      action: fila.action,
      entityType: fila.entityType,
      entityId: fila.entityId ?? null,
      description: fila.description ?? null,
      userName: actorNameOf(fila),
      changeCount: fila.changes?.length ?? 0,
      createdAt: fila.createdAt,
    });

    /*
     * Lo demás de la misma petición.
     *
     * Sin `requestId` no hay agrupación posible y la lista va vacía: es lo
     * correcto, no un error. Los registros viejos no lo traen.
     */
    const sameRequest = log.requestId
      ? await this.auditLogsRepo.find({
          where: {
            requestId: log.requestId,
            storeId: In(scope.effectiveStoreIds),
            uuid: Not(log.uuid),
          },
          relations: { user: true, changes: true },
          order: { id: 'ASC' },
          take: 25,
        })
      : [];

    /*
     * La historia del mismo objeto.
     *
     * Solo si el registro dice a qué objeto se refiere. `entityType` sin
     * `entityId` —una acción sobre la tienda entera— no tiene historia propia
     * que enseñar sin mezclarla con la de todos los demás.
     */
    const sameEntity =
      log.entityId != null
        ? await this.auditLogsRepo.find({
            where: {
              entityType: log.entityType,
              entityId: log.entityId,
              storeId: In(scope.effectiveStoreIds),
            },
            relations: { user: true, changes: true },
            order: { id: 'DESC' },
            take: 26,
          })
        : [];

    return {
      uuid: log.uuid,
      action: log.action,
      actorType: log.actorType,
      entityType: log.entityType,
      entityId: log.entityId ?? null,
      description: log.description ?? null,
      createdAt: log.createdAt,
      userUuid: log.user?.uuid ?? null,
      userName: actorNameOf(log),
      userEmail: log.user?.email ?? null,
      storeName: log.store?.name ?? null,
      branchName: log.storeBranch?.name ?? null,
      ipAddress: log.ipAddress ?? null,
      userAgent: log.userAgent ?? null,
      requestId: log.requestId ?? null,
      metadata: log.metadata ?? null,
      changes: (log.changes ?? []).map((change) => ({
        fieldName: change.fieldName,
        oldValue: change.oldValue ?? null,
        newValue: change.newValue ?? null,
      })),
      changeCount: log.changes?.length ?? 0,
      sameRequest: sameRequest.map(toNeighbour),
      entityHistory: sameEntity
        .filter((fila) => fila.uuid !== log.uuid)
        .slice(0, 25)
        .map(toNeighbour),
      entityTouchCount: sameEntity.length,
    };
  }

  /**
   * Catálogo de acciones que **esta tienda tiene de verdad**.
   *
   * No se devuelve el enum entero a propósito: de las 24 acciones posibles una
   * pulpería produce cinco o seis, y un desplegable con dieciocho opciones que
   * nunca devuelven nada es peor que no tener filtro.
   */
  async findActions(scope: TenantScope): Promise<AuditAction[]> {
    const rows: Array<{ action: AuditAction }> = await this.auditLogsRepo
      .createQueryBuilder('log')
      // `.distinct(true)` y no 'DISTINCT …' dentro del select: escrito a mano,
      // TypeORM no traduce la propiedad a su columna y el SQL sale inválido.
      .select('log.action', 'action')
      .distinct(true)
      .where('log.storeId IN (:...storeIds)', {
        storeIds: scope.effectiveStoreIds,
      })
      .orderBy('log.action', 'ASC')
      .getRawMany();

    return rows.map((row) => row.action);
  }

  /** Igual, para los tipos de entidad. */
  async findEntityTypes(scope: TenantScope): Promise<string[]> {
    const rows: Array<{ entityType: string }> = await this.auditLogsRepo
      .createQueryBuilder('log')
      .select('log.entityType', 'entityType')
      .distinct(true)
      .where('log.storeId IN (:...storeIds)', {
        storeIds: scope.effectiveStoreIds,
      })
      .orderBy('log.entityType', 'ASC')
      .getRawMany();

    return rows.map((row) => row.entityType);
  }

  /**
   * Quiénes aparecen en la auditoría de esta tienda.
   *
   * Sale de los propios registros y no de la lista de usuarios: interesa quien
   * dejó rastro, incluido alguien que ya no trabaja ahí. Un desplegable con los
   * usuarios actuales dejaría fuera justamente al que se busca.
   */
  async findActors(
    scope: TenantScope,
  ): Promise<Array<{ uuid: string; name: string }>> {
    const rows: Array<{
      uuid: string;
      firstname: string;
      lastname: string;
      email: string;
    }> = await this.auditLogsRepo
      .createQueryBuilder('log')
      .innerJoin('log.user', 'u')
      .select('u.uuid', 'uuid')
      .addSelect('u.firstname', 'firstname')
      .addSelect('u.lastname', 'lastname')
      .addSelect('u.email', 'email')
      .distinct(true)
      .where('log.storeId IN (:...storeIds)', {
        storeIds: scope.effectiveStoreIds,
      })
      .orderBy('u.firstname', 'ASC')
      .getRawMany();

    return rows.map((row) => ({
      uuid: row.uuid,
      name:
        [row.firstname, row.lastname].filter(Boolean).join(' ').trim() ||
        row.email,
    }));
  }

  /**
   * Traduce el rango de fechas al `where`.
   *
   * `YYYY-MM-DD` se interpreta como **día natural en la hora del servidor**, no
   * como medianoche UTC. La diferencia no es teórica: `new Date("2026-08-16")`
   * es medianoche UTC, que en Nicaragua (UTC-6) son las seis de la tarde del
   * día 15. Aplicarle `setHours(23,59)` --que trabaja en local-- devolvía el 15
   * a las 23:59, o sea el 16 a las 05:59 UTC: el filtro respondía sin error y se
   * comía casi toda la jornada. Costó un caso de prueba verlo, porque un rango
   * que devuelve de menos parece un día tranquilo.
   *
   * El "hasta" incluye el día entero: quien escribe una fecha espera que ese
   * día entre completo.
   */
  private dateRange(
    from?: string,
    to?: string,
  ): FindOptionsWhere<AuditLog> | Record<string, never> {
    if (!from && !to) return {};

    /** Una fecha sin hora se ancla al día local; una con hora se respeta. */
    const atLocal = (value: string, endOfDay: boolean): Date =>
      /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(value + 'T' + (endOfDay ? '23:59:59.999' : '00:00:00.000'))
        : new Date(value);

    const start = from ? atLocal(from, false) : undefined;
    const end = to ? atLocal(to, true) : undefined;

    if (start && end) return { createdAt: Between(start, end) };
    if (start) return { createdAt: MoreThanOrEqual(start) };
    return { createdAt: LessThanOrEqual(end as Date) };
  }
}
