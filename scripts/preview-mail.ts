/**
 * Vista previa del correo de restablecimiento.
 *
 * Escribe el HTML a disco para poder abrirlo en el navegador, y arma el mensaje
 * MIME completo con nodemailer para comprobar que el logo viaja incrustado.
 *
 *   npx ts-node scripts/preview-mail.ts
 */
import { createTransport } from 'nodemailer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  logoAttachment,
  renderPasswordReset,
} from '../src/mail/templates/password-reset.template';

const main = async (): Promise<void> => {
  const mail = renderPasswordReset({
    firstname: 'Doña Chepita',
    resetUrl:
      'http://localhost:3001/auth/reset-password?token=Xk3n9QsP2vL7mR4tY8wZ1aB6cD0eF5gH-jK2lM',
    ttlMinutes: 60,
  });

  const outDir = join(__dirname, '..', 'tmp');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'password-reset.html'), mail.html, 'utf8');
  writeFileSync(join(outDir, 'password-reset.txt'), mail.text, 'utf8');

  // `streamTransport` arma el MIME de verdad sin mandar nada: es la forma de
  // ver si el adjunto del logo quedó bien referenciado por `cid:`.
  const transport = createTransport({ streamTransport: true, buffer: true });
  const info = await transport.sendMail({
    from: { name: 'Nicore', address: 'no-responder@nicore.ni' },
    to: 'chepita@pulperia.ni',
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    attachments: [logoAttachment()],
  });

  const mime = (info.message as Buffer).toString('utf8');
  writeFileSync(join(outDir, 'password-reset.eml'), mime, 'utf8');

  console.log('asunto:', mail.subject);
  console.log('tamaño del MIME:', mime.length, 'bytes');
  console.log('lleva el logo incrustado:', mime.includes('Content-ID: <nicore-logo>'));
  console.log('lleva parte de texto:', mime.includes('Content-Type: text/plain'));
  console.log('lleva parte HTML:', mime.includes('Content-Type: text/html'));
  console.log('imagen en base64:', mime.includes('Content-Type: image/png'));
};

void main();
