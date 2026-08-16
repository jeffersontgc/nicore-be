import { Global, Module } from '@nestjs/common';

import { MailerService } from './services/mailer.service';

/**
 * Envío de correo saliente.
 *
 * Va como `@Global()` porque no pertenece a ningún dominio: lo va a necesitar
 * auth para el restablecimiento, cobranza para los avisos de mora y
 * notificaciones cuando se implemente su fan-out. Importarlo en cada módulo
 * solo repetiría la misma línea sin comprar nada.
 */
@Global()
@Module({
  providers: [MailerService],
  exports: [MailerService],
})
export class MailModule {}
