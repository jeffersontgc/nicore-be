import { join } from 'node:path';

import type { MailAttachment } from '../services/mailer.service';

/** El logo viaja incrustado (`cid:`) y no como enlace. Ver abajo. */
export const LOGO_CID = 'nicore-logo';

export const logoAttachment = (): MailAttachment => ({
  filename: 'nicore-logo.png',
  // `__dirname` apunta a `dist/mail/templates` en ejecución, así que el activo
  // tiene que copiarse al compilar: `nest-cli.json` lo incluye en `assets`.
  path: join(__dirname, '..', 'assets', 'nicore-logo.png'),
  cid: LOGO_CID,
});

interface Params {
  /** Nombre de pila, para que el correo no empiece con "Estimado usuario". */
  firstname: string;
  /** Enlace completo al formulario, con el token en la query. */
  resetUrl: string;
  /** Minutos que dura el enlace. */
  ttlMinutes: number;
}

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

/** Escapa lo que se interpola dentro del HTML. */
const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const humanizeMinutes = (minutes: number): string => {
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? '1 hora' : `${hours} horas`;
  }
  return `${minutes} minutos`;
};

/**
 * Correo de restablecimiento de contraseña.
 *
 * Está escrito con tablas y estilos en línea, que en 2026 sigue siendo lo único
 * que renderiza igual en Outlook, Gmail y el cliente de un Android barato. Las
 * reglas que se siguen, y por qué:
 *
 * - **El logo va incrustado como adjunto `cid:`**, no como `<img src="https://…">`.
 *   Gmail y Outlook bloquean las imágenes remotas por defecto, y el logo es lo
 *   que hace que el correo se reconozca como de Nicore antes de leerlo. Un
 *   `data:` URI tampoco vale: Gmail lo descarta.
 * - **El enlace aparece además como texto copiable.** Los filtros corporativos
 *   reescriben o rompen los `href`, y sin la URL a la vista el correo se vuelve
 *   inútil sin que nadie sepa por qué.
 * - **El botón es una tabla, no un `<a>` con `padding`.** Outlook ignora el
 *   padding de un enlace y lo deja como texto suelto.
 * - **Hay preencabezado.** Es la línea que la bandeja enseña junto al asunto;
 *   sin ella se cuela ahí el principio del HTML.
 * - **Ningún texto vive solo en una imagen**, para quien las tenga bloqueadas.
 * - El botón mide 48 px de alto: esto se abre en un teléfono.
 */
export const renderPasswordReset = ({
  firstname,
  resetUrl,
  ttlMinutes,
}: Params): RenderedMail => {
  const lifetime = humanizeMinutes(ttlMinutes);
  const name = escapeHtml(firstname);
  const safeUrl = escapeHtml(resetUrl);

  const subject = 'Restablecé tu contraseña de Nicore';
  const preheader = `Elegí una contraseña nueva. El enlace vence en ${lifetime}.`;

  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${subject}</title>
<style>
  /* Los clientes que sí soportan media queries reducen los márgenes en
     pantallas angostas. Los que no, se quedan con los estilos en línea. */
  @media only screen and (max-width: 600px) {
    .frame { padding: 16px !important; }
    .card  { padding: 28px 22px !important; }
    .title { font-size: 21px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background-color:#f7f8fc;">
  <!-- Preencabezado: lo lee la bandeja, no se ve al abrir. -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">
    ${escapeHtml(preheader)}
    <!-- Relleno para que la bandeja no siga tomando texto del cuerpo. -->
    ${'&#847;&zwnj;&nbsp;'.repeat(60)}
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f7f8fc;">
    <tr>
      <td align="center" class="frame" style="padding:32px 16px;">

        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">

          <!-- Cabecera de marca -->
          <tr>
            <td align="center" style="background-color:#14162e;border-radius:16px 16px 0 0;padding:28px 24px;">
              <img src="cid:${LOGO_CID}" width="120" height="60" alt="Nicore"
                   style="display:block;border:0;outline:none;text-decoration:none;width:120px;height:60px;">
            </td>
          </tr>

          <!-- Cuerpo -->
          <tr>
            <td class="card" style="background-color:#ffffff;padding:36px 40px;border-left:1px solid #e4e7f0;border-right:1px solid #e4e7f0;">

              <h1 class="title" style="margin:0 0 14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:23px;line-height:1.25;font-weight:700;color:#1b1e33;letter-spacing:-0.01em;">
                Hola, ${name}
              </h1>

              <p style="margin:0 0 26px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;color:#5c6377;">
                Pediste restablecer la contraseña de tu cuenta de Nicore.
                Tocá el botón y elegí una nueva.
              </p>

              <!-- Botón a prueba de Outlook: el color va en la celda. -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 26px;">
                <tr>
                  <td align="center" bgcolor="#4a3aff" style="background-color:#4a3aff;border-radius:8px;">
                    <a href="${safeUrl}"
                       style="display:inline-block;padding:0 30px;height:48px;line-height:48px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">
                      Elegir contraseña nueva
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.6;color:#5c6377;">
                Si el botón no funciona, copiá y pegá esta dirección en tu navegador:
              </p>
              <p style="margin:0 0 26px;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:13px;line-height:1.6;word-break:break-all;">
                <a href="${safeUrl}" style="color:#4a3aff;text-decoration:underline;">${safeUrl}</a>
              </p>

              <!-- Vencimiento y qué hacer si no fue el usuario. Enmarcado
                   porque es la parte que hay que leer aunque se lea en diagonal. -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #e4e7f0;">
                <tr>
                  <td style="padding-top:22px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.65;color:#5c6377;">
                    <strong style="color:#1b1e33;">El enlace vence en ${lifetime}</strong> y sirve una sola vez.
                    <br>
                    ¿No pediste esto? Ignorá el correo: tu contraseña no cambia
                    mientras no abras el enlace y elijas una nueva.
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- Pie -->
          <tr>
            <td align="center" style="background-color:#f2f3fa;border:1px solid #e4e7f0;border-top:0;border-radius:0 0 16px 16px;padding:22px 30px;">
              <p style="margin:0 0 4px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:13px;line-height:1.5;color:#5c6377;">
                <strong style="color:#1b1e33;">Nicore</strong> — El núcleo de tu negocio.
              </p>
              <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#5c6377;">
                Este correo es automático. No hace falta responderlo.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  // La parte de texto no es un descarte del HTML: se lee tal cual en clientes
  // sin HTML, y su ausencia penaliza en los filtros de spam.
  const text = [
    `Hola, ${firstname}`,
    '',
    'Pediste restablecer la contraseña de tu cuenta de Nicore.',
    'Abrí esta dirección para elegir una nueva:',
    '',
    resetUrl,
    '',
    `El enlace vence en ${lifetime} y sirve una sola vez.`,
    '',
    '¿No pediste esto? Ignorá el correo: tu contraseña no cambia mientras no',
    'abras el enlace y elijas una nueva.',
    '',
    '—',
    'Nicore — El núcleo de tu negocio.',
    'Este correo es automático. No hace falta responderlo.',
  ].join('\n');

  return { subject, html, text };
};
