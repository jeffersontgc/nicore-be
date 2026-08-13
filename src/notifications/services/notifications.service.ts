import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { FetchUserNotificationsArgs } from '../dto/fetch-user-notifications.args';
import { Notification } from '../entities/notification.entity';
import { UserNotification } from '../entities/user-notification.entity';

/**
 * Servicio de notificaciones.
 * Solo expone consultas básicas (sin mutaciones por ahora).
 */
@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(UserNotification)
    private readonly userNotificationRepo: Repository<UserNotification>,
    @InjectRepository(Notification)
    private readonly notificationRepo: Repository<Notification>,
  ) {}

  /** Listado paginado de la bandeja de notificaciones de un usuario. */
  async findAll(userUuid: string, args: FetchUserNotificationsArgs) {
    const { page, take, search, isRead, isArchived, priority } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<UserNotification> = {
      user: { uuid: userUuid },
    };
    if (isRead !== undefined && isRead !== null) baseWhere.isRead = isRead;
    if (isArchived !== undefined && isArchived !== null) {
      baseWhere.isArchived = isArchived;
    }
    if (priority) baseWhere.notification = { priority };

    const where: FindOptionsWhere<UserNotification> = search
      ? {
          ...baseWhere,
          notification: {
            ...(priority ? { priority } : {}),
            title: ILike(`%${search}%`),
          },
        }
      : baseWhere;

    const [data, total] = await this.userNotificationRepo.findAndCount({
      where,
      relations: { notification: true },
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

  /** Obtiene una notificación por su uuid con sus relaciones directas. */
  async findOne(uuid: string): Promise<Notification> {
    const notification = await this.notificationRepo.findOne({
      where: { uuid },
      relations: { store: true, userTenant: true, template: true },
    });
    if (!notification) {
      throw new NotFoundException(`Notificación ${uuid} no encontrada`);
    }
    return notification;
  }
}
