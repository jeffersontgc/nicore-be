import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';

/**
 * Worker de la cola `notifications`.
 * Procesa los trabajos de fan-out: expandir una notificación en sus
 * destinatarios y sus entregas por canal.
 */
@Processor('notifications')
export class NotificationsFanoutProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsFanoutProcessor.name);

  async process(job: Job): Promise<void> {
    switch (job.name) {
      case 'fanout':
        // TODO: implementar el fan-out de la notificación:
        // 1. Resolver los destinatarios (`notification_recipients`) según
        //    el `recipientType` de la notificación.
        // 2. Aplicar las preferencias del usuario (`notification_preferences`)
        //    y los canales habilitados del evento (`notification_event_channels`).
        // 3. Crear las entregas (`notification_deliveries`) por canal y
        //    encolar su envío.
        // 4. Actualizar el estado de la notificación (`processed_at`, `status`).
        break;
      default:
        this.logger.warn(`Trabajo no soportado en la cola: ${job.name}`);
        break;
    }
    return Promise.resolve();
  }
}
