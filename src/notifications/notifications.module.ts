import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Notification } from './entities/notification.entity';
import { NotificationDelivery } from './entities/notification-delivery.entity';
import { NotificationDeliveryAttempt } from './entities/notification-delivery-attempt.entity';
import { NotificationDevice } from './entities/notification-device.entity';
import { NotificationEvent } from './entities/notification-event.entity';
import { NotificationEventChannel } from './entities/notification-event-channel.entity';
import { NotificationPreference } from './entities/notification-preference.entity';
import { NotificationRecipient } from './entities/notification-recipient.entity';
import { NotificationTemplate } from './entities/notification-template.entity';
import { UserNotification } from './entities/user-notification.entity';
import { NotificationsFanoutProcessor } from './processors/notifications-fanout.processor';
import { NotificationsResolver } from './resolvers/notifications.resolver';
import { NotificationsService } from './services/notifications.service';

/**
 * Módulo de notificaciones: plantillas, notificaciones, destinatarios,
 * entregas e intentos, bandeja del usuario, preferencias, dispositivos
 * y catálogo de eventos con sus canales. Incluye la cola `notifications`
 * para el procesamiento asíncrono del fan-out.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      NotificationTemplate,
      Notification,
      NotificationRecipient,
      NotificationDelivery,
      NotificationDeliveryAttempt,
      UserNotification,
      NotificationPreference,
      NotificationDevice,
      NotificationEvent,
      NotificationEventChannel,
    ]),
    BullModule.registerQueue({
      name: 'notifications',
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    }),
  ],
  providers: [
    NotificationsService,
    NotificationsResolver,
    NotificationsFanoutProcessor,
  ],
  exports: [TypeOrmModule, NotificationsService],
})
export class NotificationsModule {}
