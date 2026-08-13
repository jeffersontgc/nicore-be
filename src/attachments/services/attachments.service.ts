import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchAttachmentsArgs } from '../dto/fetch-attachments.args';
import { Attachment } from '../entities/attachment.entity';

/**
 * Servicio de adjuntos. Expone consultas de solo lectura
 * (listado paginado y detalle por uuid).
 */
@Injectable()
export class AttachmentsService {
  constructor(
    @InjectRepository(Attachment)
    private readonly attachmentsRepo: Repository<Attachment>,
  ) {}

  /**
   * Lista adjuntos con paginación estándar, búsqueda por nombre original o
   * título y filtros por estado, visibilidad y referencia polimórfica.
   */
  async findAll(scope: TenantScope, args: FetchAttachmentsArgs) {
    const { page, take, search, status, visibility, entityType, entityId } =
      args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera. `store_id` es
    // nullable, así que los adjuntos sin tienda quedan fuera del listado: no
    // pertenecen a ningún negocio y no deben verse desde uno concreto.
    const baseWhere: FindOptionsWhere<Attachment> = {
      storeId: In(scope.effectiveStoreIds),
      ...(status && { status }),
      ...(visibility && { visibility }),
      ...(entityType && { entityType }),
      ...(entityId && { entityId }),
    };

    const where = search
      ? [
          { ...baseWhere, originalFilename: ILike(`%${search}%`) },
          { ...baseWhere, title: ILike(`%${search}%`) },
        ]
      : baseWhere;

    const [data, total] = await this.attachmentsRepo.findAndCount({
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
   * Obtiene un adjunto por su uuid, con sus relaciones directas.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así un
   * adjunto de otra tienda devuelve "no encontrado" en lugar de revelar que
   * existe pero no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<Attachment> {
    const attachment = await this.attachmentsRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: { store: true, uploader: true },
    });
    if (!attachment) {
      throw new NotFoundException(`Adjunto ${uuid} no encontrado`);
    }
    return attachment;
  }
}
