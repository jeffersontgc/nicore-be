# ⚙️ Variables de entorno

Copia `.env.example` a `.env` y ajusta los valores. Todas las variables se validan con Joi al arrancar (`src/app.module.ts`): si falta una obligatoria o no cumple el formato, la aplicación **no arranca**.

## Aplicación

| Variable | Obligatoria | Default | Descripción |
|---|---|---|---|
| `NODE_ENV` | no | `development` | En `production` se activan HSTS, CSP, CORS estricto, cookies `secure` y rate limiting |
| `PORT` | no | `3000` | Puerto HTTP |
| `FRONTEND_URL` | no | `http://localhost:3001` | Orígenes permitidos por CORS. Acepta varios separados por coma |
| `GRAPHQL_PLAYGROUND` | no | — | `1` habilita playground e introspección. Déjalo apagado en producción |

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
