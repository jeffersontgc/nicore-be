# ⚙️ Variables de entorno

Copia `.env.example` a `.env` y ajusta los valores. Todas las variables se validan con Joi al arrancar (`src/app.module.ts`): si falta una obligatoria o no cumple el formato, la aplicación **no arranca**.

## Aplicación

| Variable | Obligatoria | Default | Descripción |
|---|---|---|---|
| `NODE_ENV` | no | `development` | En `production` se activan HSTS, CSP, CORS estricto, cookies `secure` y rate limiting |
| `PORT` | no | `3000` | Puerto HTTP |
| `FRONTEND_URL` | no | `http://localhost:3001` | Orígenes permitidos por CORS. Acepta varios separados por coma |
| `STORE_URL` | no | primer origen de `FRONTEND_URL` | Base de los enlaces que se mandan por correo. **Una sola dirección** |
| `GRAPHQL_PLAYGROUND` | no | — | `1` habilita playground e introspección. Déjalo apagado en producción |

`STORE_URL` existe aparte de `FRONTEND_URL` porque aquella admite una lista y
esta tiene que ser una sola dirección: pegarle `/auth/reset-password` a
`"http://a,http://b"` produce un enlace roto, y el fallo solo se vería en la
bandeja de quien lo recibe. Mientras haya un solo origen no hace falta definirla.

## Correo saliente

| Variable | Obligatoria | Default | Descripción |
|---|---|---|---|
| `MAIL_DRIVER` | no | `log` | `log` escribe el correo en la consola sin enviarlo; `smtp` envía de verdad |
| `MAIL_HOST` | no | `smtp-relay.brevo.com` | Servidor SMTP |
| `MAIL_PORT` | no | `587` | `465` usa TLS implícito; cualquier otro arranca con STARTTLS |
| `MAIL_USER` | con `smtp` | — | Login SMTP del proveedor |
| `MAIL_PASSWORD` | con `smtp` | — | Clave SMTP |
| `MAIL_FROM` | no | `no-responder@nicore.ni` | Remitente. **Tiene que estar verificado en el proveedor** |
| `MAIL_FROM_NAME` | no | `Nicore` | Nombre que se ve en la bandeja |

El valor por defecto es `log` a propósito: en desarrollo nadie quiere gastar la
cuota diaria del relé ni mandarle correos de prueba a direcciones reales, y con
`log` el enlace de restablecimiento aparece en la consola listo para copiar.

### Por qué Brevo, y cómo se cambia

Se eligió por dos cosas: **300 correos diarios gratis para siempre** y que **no
exige dominio propio** — basta con verificar la dirección de envío desde su
panel, incluso una de Gmail. Eso permitía empezar sin esperar a tener el dominio
de Nicore ni acceso a su DNS.

Se descartó Resend, que tiene mejor SDK, justamente por el dominio: sin uno
verificado solo deja enviarte correos a vos mismo, así que no se podría probar
con el dueño de una tienda real. Su límite diario también es más bajo (100).

Como todo va por SMTP estándar con nodemailer, **cambiar de proveedor es cambiar
estas variables**, no tocar código. Las credenciales de Brevo salen de su panel
en *SMTP & API → Credenciales SMTP*; `MAIL_USER` es el login que aparece ahí, que
no es el correo de la cuenta.

Cuando exista el dominio propio, lo que mejora la entregabilidad es añadirle los
registros SPF y DKIM que el proveedor indique; el código no cambia.

## Restablecimiento de contraseña

| Variable | Obligatoria | Default | Descripción |
|---|---|---|---|
| `PASSWORD_RESET_TTL_MINUTES` | no | `60` | Minutos que vive el enlace del correo. Entre 5 y 1440 |

## PostgreSQL

| Variable | Obligatoria | Default | Descripción |
|---|---|---|---|
| `POSTGRES_HOST` | **sí** | — | Host. Con docker-compose es `postgres` |
| `POSTGRES_PORT` | no | `5432` | Puerto |
| `POSTGRES_USER` | **sí** | — | Usuario |
| `POSTGRES_PASSWORD` | **sí** | — | Contraseña |
| `POSTGRES_DB` | **sí** | — | Nombre de la base de datos |
| `POSTGRES_SSL` | no | `false` | `true` para conexiones gestionadas que exigen TLS |

## Redis

| Variable | Obligatoria | Default | Descripción |
|---|---|---|---|
| `REDIS_HOST` | no | `localhost` | Host. Con docker-compose es `redis` |
| `REDIS_PORT` | no | `6379` | Puerto |
| `REDIS_PASSWORD` | no | vacío | Si se define, docker-compose arranca Redis con `--requirepass` |

## JWT

| Variable | Obligatoria | Default | Descripción |
|---|---|---|---|
| `JWT_SECRET` | **sí** | — | Firma del access token. **Mínimo 32 caracteres** |
| `JWT_ACCESS_EXPIRATION` | no | `15m` | Vida del access token |
| `JWT_REFRESH_SECRET` | **sí** | — | Firma del refresh token. **Mínimo 32 caracteres, distinto del anterior** |
| `JWT_REFRESH_EXPIRATION` | no | `7d` | Vida del refresh token y de la sesión |

Genera secretos con:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Cómo se consume la configuración

Nunca se lee `process.env` directamente en los servicios. Todo pasa por `src/config/index.ts`, que expone un objeto tipado:

```ts
constructor(@Inject(config.KEY) private readonly configService: ConfigType<typeof config>) {}

// ...
this.configService.jwt.accessExpiration;
this.configService.postgres.host;
```
