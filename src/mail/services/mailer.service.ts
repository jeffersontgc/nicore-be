import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

import config from '../../config';

/** Imagen incrustada en el cuerpo del correo, referenciada como `cid:`. */
export interface MailAttachment {
  filename: string;
  path: string;
  cid: string;
}

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  /** Alternativa en texto plano. Obligatoria, ver abajo. */
  text: string;
  attachments?: MailAttachment[];
}

/**
 * Envío de correo.
 *
 * Es SMTP y no el SDK de un proveedor: hoy detrás está Brevo (300 correos
 * diarios gratis, y basta con verificar la dirección de envío, sin exigir
 * dominio propio), pero cambiar a otro es tocar variables de entorno. Un SDK
 * habría metido su cliente en el código de dominio.
 *
 * **`send` no lanza nunca.** Devuelve si salió o no, y quien llama decide. Es
 * deliberado: en el restablecimiento de contraseña, dejar escapar el fallo del
 * correo hacia el usuario delataría qué direcciones existen —solo fallaría para
 * las que sí tienen cuenta—, que es justo lo que la respuesta genérica está
 * evitando. El fallo se registra con nivel `error` para que se vea en el log.
 */
@Injectable()
export class MailerService implements OnModuleInit {
  private readonly logger = new Logger(MailerService.name);
  private transporter: Transporter | null = null;

  constructor(
    @Inject(config.KEY)
    private readonly configService: ConfigType<typeof config>,
  ) {}

  private get enabled(): boolean {
    return this.configService.mail.driver === 'smtp';
  }

  onModuleInit(): void {
    if (!this.enabled) {
      this.logger.warn(
        'MAIL_DRIVER no es "smtp": los correos se escriben en el log y no se envían.',
      );
      return;
    }

    const { host, port, user, password } = this.configService.mail;

    if (!user || !password) {
      this.logger.error(
        'MAIL_DRIVER=smtp pero faltan MAIL_USER o MAIL_PASSWORD. No se enviará nada.',
      );
      return;
    }

    this.transporter = nodemailer.createTransport({
      host,
      port,
      // 465 es TLS implícito; 587 arranca en claro y sube con STARTTLS, que es
      // lo que usa Brevo.
      secure: port === 465,
      auth: { user, pass: password },
    });

    // Se comprueba la conexión al arrancar, pero sin tumbar el proceso: que el
    // relé de correo esté caído no debe impedir vender.
    this.transporter
      .verify()
      .then(() => this.logger.log(`SMTP listo en ${host}:${port}`))
      .catch((error: Error) =>
        this.logger.error(`SMTP no responde en ${host}:${port}`, error.message),
      );
  }

  async send(message: MailMessage): Promise<boolean> {
    const { from, fromName } = this.configService.mail;

    if (!this.transporter) {
      // Sin transporte se escribe el correo entero, cuerpo de texto incluido:
      // en desarrollo eso es lo que permite copiar el enlace del log y seguir.
      this.logger.log(
        [
          '─── correo no enviado (MAIL_DRIVER=log) ───',
          `para:    ${message.to}`,
          `asunto:  ${message.subject}`,
          message.text,
          '───────────────────────────────────────────',
        ].join('\n'),
      );
      return false;
    }

    try {
      await this.transporter.sendMail({
        from: { name: fromName, address: from },
        to: message.to,
        subject: message.subject,
        // Se manda siempre con alternativa en texto: hay clientes que no pintan
        // HTML, y un correo sin parte de texto puntúa peor en los filtros de
        // spam — que es exactamente donde no puede acabar un restablecimiento.
        text: message.text,
        html: message.html,
        attachments: message.attachments,
      });
      return true;
    } catch (error) {
      this.logger.error(
        `No se pudo enviar "${message.subject}" a ${message.to}`,
        error instanceof Error ? error.message : String(error),
      );
      return false;
    }
  }
}
