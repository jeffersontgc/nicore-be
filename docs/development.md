# 🛠️ Desarrollo

## Requisitos

- Node.js 22+
- Yarn
- Docker y Docker Compose (o PostgreSQL 16 + Redis 7 locales)

## Puesta en marcha

### Opción A — Todo con Docker

```bash
cp .env.example .env
# edita .env: pon POSTGRES_HOST=postgres y REDIS_HOST=redis, y cambia los secretos JWT

docker compose up -d --build
docker compose exec app node -e "require('./dist/main')" # la app ya está corriendo; ver logs con:
docker compose logs -f app
```

Las migraciones no corren solas. Aplícalas desde el host apuntando al Postgres del contenedor:

```bash
yarn migrations:run
```

### Opción B — Servicios en Docker, aplicación en local (recomendado para desarrollar)

```bash
cp .env.example .env        # deja POSTGRES_HOST=localhost y REDIS_HOST=localhost
yarn install
docker compose up -d postgres redis
yarn migrations:run
yarn start:dev
```

## Comprobar que funciona

| URL | Qué es |
|---|---|
| http://localhost:3000/ | Ping del servicio |
| http://localhost:3000/health | Estado del servicio y de la base de datos |
| http://localhost:3000/graphql | Playground de GraphQL (requiere `GRAPHQL_PLAYGROUND=1`) |
| http://localhost:3000/api/docs | Swagger de los endpoints REST (solo fuera de producción) |

Prueba rápida del flujo de autenticación en el playground:

```graphql
mutation {
  register(input: {
    firstname: "Ana", lastname: "Pérez",
    email: "ana@tienda.com", password: "contrasena-segura"
  }) {
    accessToken
    expiresIn
    user { uuid email }
  }
}
```

Copia el `accessToken` en los headers del playground como `{ "Authorization": "Bearer <token>" }` y prueba `query { me { uuid email } }`.

## Comandos

| Comando | Descripción |
|---|---|
| `yarn start:dev` | Servidor en modo watch |
| `yarn start:debug` | Watch + inspector |
| `yarn build` | Compila a `dist/` |
| `yarn start:prod` | Ejecuta el build |
| `yarn lint` | ESLint con `--fix` |
| `yarn format` | Prettier sobre `src/` y `test/` |
| `yarn test` | Tests unitarios |
| `yarn test:e2e` | Tests end-to-end |
| `yarn test:cov` | Cobertura |
| `yarn migrations:run` | Aplica migraciones pendientes |
| `yarn migrations:revert` | Revierte la última migración |
| `yarn migrations:create src/database/migrations/Nombre` | Migración vacía |
| `yarn migrations:generate src/database/migrations/Nombre` | Migración por diff entidades ↔ BD |
| `yarn seed:system` | Siembra la cuenta de plataforma que abre el console |
| `yarn seed:demo` | Siembra la tienda de demostración: un mes de operación completo |
| `yarn seed:demo:fresh` | La borra y la vuelve a sembrar de cero |
| `yarn seed:demo:reset` | Solo la borra |
| `yarn audit:store [nombre]` | Audita el flujo: 37 invariantes que cruzan módulos |

`seed:system` toma las credenciales del entorno y se corre a mano, una vez:

```bash
SYSTEM_EMAIL=admin@nicore.ni SYSTEM_PASSWORD=... yarn seed:system
```

Es un script y no una migración porque lleva una contraseña, y una migración
queda en el repositorio y se ejecuta igual en todos los entornos. Es idempotente:
si el correo ya existe, no lo toca. Ver [auth.md](./auth.md#sembrar-el-usuario-de-plataforma).

`seed:demo` deja una ferretería con un mes de operación —265 ventas en 78 turnos
de caja, fiado a medio cobrar, compras, gastos, entregas, asistencia, comisiones
devengadas y 306 asientos contables— y **pasa por los servicios de verdad**, no
por `INSERT`. Tarda unos cuarenta segundos, se puede repetir sin duplicar nada y
necesita `seed:system` antes.

`audit:store` comprueba que **las cifras de un módulo coincidan con las del de al
lado**: la bodega contra la cuenta de inventario, la cartera contra cuentas por
cobrar, el arqueo de cada turno, la partida doble. Sale con código 1 si alguna
falla, así que sirve en una tubería. Sin argumento audita la tienda demo; con el
nombre de otra, esa. Ver [demo-seed.md](./demo-seed.md).

## Añadir un módulo

1. Lee [standards.md](./standards.md) — es la especificación normativa.
2. Copia la estructura de `src/products/` como referencia viva.
3. Registra el módulo en `src/app.module.ts`.
4. Si añades tablas, crea también su migración.
5. Actualiza [entity-map.md](./entity-map.md) y [modules.md](./modules.md).

## Notas de trabajo

**El esquema GraphQL se autogenera.** `src/schema.graphql` se reescribe en cada arranque a partir de los decoradores. Está en `.gitignore`: no lo edites a mano.

**Sin alias de importación.** Todas las rutas son relativas (`../../utils/enums`), igual que en el backend de referencia.

**Prettier:** `singleQuote: true`, `trailingComma: 'all'`. Pásalo antes de commitear.

**Migraciones a mano.** `migrations:generate` sirve de borrador, pero revisa siempre el SQL resultante: TypeORM no siempre acierta con enums, índices parciales o columnas generadas.
