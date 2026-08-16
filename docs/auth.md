# 🔐 Autenticación y autorización

El módulo `src/auth/` implementa autenticación con JWT de dos tokens y sesiones persistidas en base de datos.

## Piezas

```
src/auth/
├── auth.module.ts          Registra JwtModule, PassportModule y las entidades User/UserSession
├── auth.service.ts         Toda la lógica: registro, login, rotación, revocación, cambio de contraseña
├── auth.resolver.ts        API GraphQL
├── auth.controller.ts      Espejo REST en /auth (para clientes que no usan GraphQL)
├── auth.cookies.ts         Helpers de la cookie httpOnly del refresh token
├── decorators/
│   ├── current-user.decorator.ts       @CurrentUser() en resolvers GraphQL
│   ├── current-user-rest.decorator.ts  @CurrentUserRest() en controllers REST
│   └── public.decorator.ts             @Public() marca un handler como abierto
├── dto/                    RegisterInput, LoginInput, ChangePasswordInput
├── guards/
│   ├── gql-auth.guard.ts   GqlAuthGuard — protege resolvers
│   └── jwt-auth.guard.ts   JwtAuthGuard — protege controllers
├── models/                 AuthResponse, AccessTokenResponse
└── strategies/jwt.strategy.ts   Valida el access token y revalida al usuario en cada petición
```

## Modelo de tokens

| Token | Vida | Dónde viaja | Contenido |
|---|---|---|---|
| **Access token** | `JWT_ACCESS_EXPIRATION` (15m por defecto) | Header `Authorization: Bearer …` | `{ sub: user.uuid, email }` |
| **Refresh token** | `JWT_REFRESH_EXPIRATION` (7d por defecto) | Cookie httpOnly `ms_refresh_token` | `{ sub: user.uuid, sid: session.uuid }` |

Decisiones de seguridad:

- **El payload del access token es mínimo.** No incluye roles ni permisos: un JWT no verificado del lado servidor es falsificable en su contenido si se confía ciegamente. Los permisos se resuelven consultando la base de datos.
- **El refresh token nunca se devuelve en el cuerpo de la respuesta.** Va en cookie `httpOnly`, `sameSite: strict`, y `secure` en producción, de modo que JavaScript del navegador no puede leerlo (mitiga XSS) ni un sitio externo enviarlo (mitiga CSRF).
- **Se guarda el hash bcrypt del refresh token**, no el token. Si la base de datos se filtra, los refresh tokens siguen sin ser utilizables.
- **Rotación con detección de reutilización.** Cada `refreshToken` emite un token nuevo y sustituye el hash almacenado. Si llega un refresh que no coincide con el hash actual de una sesión activa, se asume que el token fue robado y se revoca la sesión completa.
- **Contraseñas con bcrypt a 12 rondas.**
- **`JwtStrategy.validate` revalida el usuario en cada petición**: si fue eliminado, suspendido o desactivado, el token deja de servir de inmediato sin esperar a que expire.
- **Mensajes de login genéricos** (`Credenciales inválidas`): no revelan si el correo existe.

## Registro: usuario + membresía

El registro no crea solo la fila en `users`. Un usuario sin membresía no puede acceder a ninguna tienda, así que **`UsersService.create()` crea el usuario y su `users_tenants` dentro de una misma transacción**; si algo falla, no queda una cuenta inutilizable a medio crear.

`AuthService.register()` solo delega y emite los tokens: la creación de usuarios pertenece a `UsersService`, no al módulo de autenticación.

```
AuthService.register()
  └─► UsersService.create()            ← transacción
        ├─ INSERT users
        ├─ RolesService.resolveOwnerRole()  ← rol OWNER (se crea la primera vez)
        └─ INSERT users_tenants (is_owner = true, status = ACTIVE, joined_at = now)
  └─► issueTokens()                    ← crea user_sessions y firma los tokens
```

La membresía se crea con:

| Campo | Valor |
|---|---|
| `role_id` | rol `OWNER` de alcance `STORE` |
| `is_owner` | `true` — quien se registra por su cuenta es dueño de su tenant |
| `status` | `ACTIVE` |
| `joined_at` | ahora |
| `created_by` | el propio usuario |

`RolesService.resolveOwnerRole()` hace *get-or-create* del rol `OWNER` participando en la transacción del llamador, de modo que el registro funciona en una base recién migrada sin depender de haber ejecutado un seed.

`CreateUserInput` acepta un `roleCode` opcional: cuando se indica (caso de usuarios invitados a una tienda existente) se busca ese rol con `RolesService.findByCode()` y la membresía se crea con `is_owner = false`.

## Sesiones

Cada login crea una fila en `user_sessions` con IP, user-agent, nombre del dispositivo y fecha de expiración. Esto permite:

- Listar los dispositivos conectados (`mySessions`).
- Revocar una sesión concreta (`revokeSession`).
- Cerrar sesión en todos los dispositivos (`logoutAll`), que también ocurre automáticamente al cambiar la contraseña.

Estados de sesión (`session_status`): `ACTIVE`, `REVOKED`, `EXPIRED`.

## API GraphQL

```graphql
mutation { register(input: {...}) { accessToken expiresIn user { uuid email } } }
mutation { signIn(input: { email: "...", password: "..." }) { accessToken expiresIn user { uuid } } }
mutation { signInConsole(input: { email: "...", password: "..." }) { accessToken expiresIn user { uuid } } }
mutation { refreshToken { accessToken expiresIn } }   # lee la cookie
mutation { logout { status message } }
mutation { logoutAll { status message } }
mutation { changePassword(input: { currentPassword: "...", newPassword: "..." }) { status } }
mutation { forgotPassword(input: { email: "..." }) { status message } }
mutation { resetPassword(input: { token: "...", newPassword: "..." }) { status message } }
mutation { revokeSession(uuid: "...") { status } }
query    { passwordResetTokenValid(token: "...") }
query    { mySessions { uuid deviceName ipAddress lastUsedAt } }
query    { me { uuid firstname email } }
query    { myTenants { uuid isOwner role { name code } } }
```

## API REST

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/auth/register` | Registro + sesión |
| POST | `/auth/sign-in` | Inicio de sesión de una tienda |
| POST | `/auth/sign-in-console` | Inicio de sesión del console |
| POST | `/auth/refresh` | Rota el access token con la cookie |
| POST | `/auth/logout` | Cierra la sesión actual |
| POST | `/auth/logout-all` | Cierra todas las sesiones (requiere Bearer) |
| POST | `/auth/change-password` | Cambia la contraseña (requiere Bearer) |
| POST | `/auth/forgot-password` | Manda el enlace de restablecimiento |
| POST | `/auth/reset-password` | Canjea el token por una contraseña nueva |
| GET | `/auth/reset-password/valid` | Dice si un token sigue sirviendo |
| GET | `/auth/sessions` | Sesiones activas (requiere Bearer) |

Todos los endpoints REST de `/auth` están bajo el perfil de rate limiting `auth` (30 peticiones / 15 min en producción). Los tres de restablecimiento van bajo `strict` (15 / 15 min): sin ese freno son un cañón de correo apuntable a cualquier dirección.

## Restablecimiento de contraseña

Un dueño o un vendedor que olvidó su clave pide un enlace desde
`/auth/forgot-password` en la aplicación de tienda, le llega un correo con un
token y elige la nueva en `/auth/reset-password`.

```
forgotPassword(email)
  └─ ¿existe y está activa la cuenta?  ── no ──▶ responde igual, no hace nada
       │ sí
       ├─ quema los tokens vivos del usuario
       ├─ guarda el SHA-256 de 32 bytes aleatorios, con vencimiento a 1 hora
       └─ manda el correo (sin esperarlo)

resetPassword(token, nueva)
  └─ UPDATE … WHERE used_at IS NULL AND expires_at > now()   ── 0 filas ──▶ error
       │ 1 fila
       ├─ guarda la contraseña nueva
       ├─ revoca TODAS las sesiones abiertas
       └─ escribe el registro de auditoría PASSWORD_RESET
```

Las decisiones que importan, todas de seguridad:

| Decisión | Por qué |
|---|---|
| `forgotPassword` responde lo mismo exista o no la cuenta | Si no, el formulario sería un comprobador de correos: se podría averiguar qué direcciones tienen cuenta y pasar a probarles contraseñas |
| El correo se manda **sin `await`** | Aparte de responder antes, evita que el tiempo delate lo que el mensaje calla: media respuesta más lenta cuando la cuenta existe permite el mismo enumerado con un cronómetro |
| El token se guarda con **SHA-256, no bcrypt** | bcrypt no se puede indexar —su sal va dentro del hash— y su lentitud solo sirve contra secretos que se pueden adivinar. Aquí son 256 bits aleatorios |
| El canje es un `UPDATE` condicional, no leer-y-escribir | Dos pestañas con el mismo enlace pasarían las dos la comprobación de "sin usar" antes de que ninguna lo marcara |
| Un solo mensaje para "no existe", "ya se usó" y "venció" | Distinguirlos le diría a quien prueba tokens al azar cuándo acertó uno |
| Restablecer **revoca todas las sesiones** | Quien restablece suele sospechar que alguien más entró; dejar viva la sesión del intruso vaciaría de sentido el cambio |
| Una cuenta inactiva no recibe enlace | Recuperar la contraseña no puede ser la puerta de atrás para revivir un acceso que alguien cerró a propósito |

`passwordResetTokenValid` existe para que la pantalla compruebe el enlace al
abrirse. Sin ella, alguien escribiría dos veces una contraseña nueva y solo al
enviar se enteraría de que el enlace había vencido.

El correo y su proveedor están en [`environment.md`](./environment.md).

## Dos puertas de entrada

El inicio de sesión está partido en dos mutaciones, una por aplicación:

| Mutación | Quién entra | Alcance del rol exigido |
|---|---|---|
| `signIn` | Dueño y vendedor de una tienda | `STORE` |
| `signInConsole` | Personal de Nicore | `SYSTEM` |

Ambas reciben `LoginInput` y devuelven `AuthResponse`. La diferencia está en
`resolveTenant`, que además de exigir que la membresía sea suya y esté activa,
**filtra por el alcance del rol**.

**Por qué son dos y no una bandera.** Son dos aplicaciones distintas en dos
puertos distintos, y cada una pide la suya. Sin el filtro, un dueño de tienda
que entrara al console recibiría un token perfectamente válido y solo fallaría
más tarde, consulta por consulta, contra `PlatformAdminGuard` — un panel entero
cargando en blanco en lugar de un mensaje al iniciar sesión.

**El orden importa.** La comprobación de alcance va *después* de validar la
contraseña. Antes sería una fuga: cualquiera podría averiguar qué correos son de
plataforma probándolos en el console y comparando los mensajes. Después no lo
es, porque quien recibe el mensaje ya demostró que la cuenta es suya.

Verificado con las cuatro combinaciones:

```
El superadministrador
  en signInConsole : entra
  en signIn        : "El usuario no tiene ninguna tienda activa"

La dueña de tienda
  en signIn        : entra
  en signInConsole : "Esta cuenta no es de personal de plataforma"

Credenciales malas
  clave equivocada : "Credenciales inválidas"
  correo inexistente: "Credenciales inválidas"   ← el mismo mensaje, sin enumeración
```

`signInConsole` **no comprueba suspensión**: la suspensión es de tiendas que no
pagaron, y quien cobra no se suspende a sí mismo.

## Sembrar el usuario de plataforma

El console no sirve de nada sin una cuenta `SYSTEM`, y no se puede crear por
`register` —que siempre da `OWNER`—. Se siembra con un script:

```bash
SYSTEM_EMAIL=admin@nicore.ni SYSTEM_PASSWORD=... yarn seed:system
```

Es un script y **no una migración** porque lleva una contraseña: una migración
se ejecuta igual en todos los entornos y queda en el repositorio, y una
credencial de administrador no puede vivir ahí. Aquí se toma del entorno y se
corre a mano, una vez, donde haga falta.

Crea el usuario y su membresía `SYSTEM` en una transacción, exige al menos 12
caracteres de contraseña —esta cuenta abre la administración de todas las
tiendas— y es idempotente: si el correo ya existe, no lo toca.

## Proteger un resolver

```ts
@Query(() => Product, { name: 'product' })
@UseGuards(GqlAuthGuard)
findOne(
  @CurrentUser() user: ValidatedUser,
  @Args('uuid', { type: () => String }) uuid: string,
) {
  return this.productsService.findOne(uuid);
}
```

No hay guard global: la protección es explícita por método, para que quede visible en el código qué es público y qué no.

## Roles

Tres, sembrados por migración (`1755300000000-SeedRoles`) y marcados `is_system` para que no se puedan modificar desde la aplicación:

| Código | Alcance | Quién es |
|---|---|---|
| `SYSTEM` | `SYSTEM` | Personal de Nicore: administra tiendas, planes y cobranza |
| `OWNER` | `STORE` | Dueño del negocio, acceso completo a sus tiendas |
| `SELLER` | `STORE` | Vendedor: opera el punto de venta |

Se siembran en migración y no se crean sobre la marcha: un rol que aparece la primera vez que alguien se registra es un rol que nadie revisó, y de él colgarán permisos.

Quien se registra por su cuenta recibe `OWNER` con `is_owner = true`. Los vendedores los da de alta el dueño.

### Guards por rol

| Guard | Exige |
|---|---|
| `GqlAuthGuard` | Sesión válida, y corta las sesiones restringidas por suspensión |
| `TenantGuard` | Que la tienda pedida sea de su membresía |
| `StoreOwnerGuard` | `is_owner = true` — un vendedor no crea otros vendedores |
| `PlatformAdminGuard` | Rol de alcance `SYSTEM` — cartera, mora y cobros |

## Alta de vendedores

`createSeller` crea **cinco cosas en una transacción**:

```
users              la cuenta de acceso
users_tenants      su membresía con rol SELLER (is_owner = false)
users_tenants_stores  acotado a la tienda donde trabaja, no a todas las del dueño
employees          su ficha de empleado
employee_users     el puente entre la cuenta y la ficha
employee_branches  su sucursal, si se indicó
```

La ficha de empleado **no es opcional**, y este es el motivo: `sale_sellers`, `commission_entries` y `employee_commission_plans` apuntan a `Employee`, no a `User`. Un vendedor creado solo como usuario podría entrar y vender, pero no podría figurar como vendedor de la venta ni cobrar comisión — un fallo que solo aparecería al cerrar la primera venta.

Solo se pide lo imprescindible: nombre, correo, contraseña y tienda. El resto de la ficha —contrato, salario, horario, documentos— se completa después desde el módulo de empleados, o nunca: obligar a rellenar una nómina para dar de alta a un cajero sobra en un negocio de tres personas.

## Modelo de permisos

El esquema incluye `roles`, `permissions`, `role_permissions` y `users_tenants`, con roles de alcance `SYSTEM` o `STORE`. Las entidades y las consultas de lectura están definidas en `src/roles/`, pero **la evaluación de permisos (guard de roles/permisos) todavía no está implementada** — es el siguiente paso natural sobre esta base.
