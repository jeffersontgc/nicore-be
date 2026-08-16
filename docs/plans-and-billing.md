# 💳 Planes, módulos y cobranza

Diseño del modelo comercial de Nicore: qué ve cada tienda, cuánto puede crecer, si puede operar hoy y cómo se controla el cobro presencial.

> **Estado: implementado.** Las diez tablas existen (migración `1755200000000-CreatePlansAndBilling`), con los catálogos sembrados: 17 módulos, 3 planes con sus techos y límites, y 6 tipos de negocio con su stack.
>
> Funcionando y verificado: resolución en cascada de módulos y límites (`subscriptions`), cobranza con pagos parciales y reactivación automática (`billing`), y el bloqueo por suspensión en el login.
>
> Pendiente: la generación automática del cargo de cada período y las mutaciones de administración (asignar plan, ajustar módulos y límites, suspender). Hoy eso se hace por base de datos.

## 1. El principio: tres capas independientes

| Capa | Responde | La decide |
|---|---|---|
| **Visibilidad** | ¿Qué módulos ve esta tienda? | El tipo de negocio (plantilla) + los ajustes del superadministrador |
| **Capacidad** | ¿Cuántos usuarios, sucursales, productos? | El plan contratado |
| **Vigencia** | ¿Puede entrar hoy? | El estado de la suscripción |

Están separadas a propósito. Si el plan decidiera también qué se ve, harían falta planes como `basic-restaurante` y `full-ferretería`, y cada tipo de negocio nuevo duplicaría el catálogo.

Un restaurante en plan full sigue sin necesitar comisiones de vendedor; una ferretería en basic sí necesita compras, aunque limitadas. El plan dice **cuánto**, el tipo de negocio dice **qué**.

Una acción se permite si: el módulo está visible **y** el plan lo incluye **y** la suscripción está vigente **y** no se superó el límite.

## 2. Modelo de datos

### Catálogos de plataforma

**`modules`** — lista canónica de módulos del sistema. Hoy no existe y hace falta para poder encender y apagar.

| Columna | Notas |
|---|---|
| `code` | `sales`, `inventory`, `purchases`, `accounting`, `deliveries`… |
| `name`, `description` | Para la interfaz de administración |
| `is_core` | Los que nunca se apagan: usuarios, tiendas, configuración, auditoría |
| `sort_order` | Orden en el menú |

**`plans`** — `TRIAL`, `BASIC`, `FULL`. Código, nombre, descripción, precio de referencia y si está activo. El precio es referencial: la venta es presencial y se puede pactar otra cosa, que se refleja en el cargo.

**`plan_modules`** — el techo de cada plan: qué módulos permite como máximo.

**`plan_limits`** — límites por plan en clave/valor (`max_branches`, `max_users`, `max_products`, `max_monthly_documents`). Clave/valor en vez de columnas fijas para que añadir un límite no obligue a migrar.

**`business_type_modules`** — la plantilla sugerida por tipo de negocio. Es el "stack" que se precarga al dar de alta una tienda. Cuelga de `business_types`, que ya existe.

### Suscripción y ajustes por tienda

**`store_subscriptions`** — una por tienda.

| Columna | Notas |
|---|---|
| `store_id`, `plan_id` | |
| `status` | `TRIAL`, `ACTIVE`, `OVERDUE`, `SUSPENDED`, `CANCELLED` |
| `trial_ends_at` | |
| `current_period_start` / `current_period_end` | Período que cubre el último cargo |
| `suspended_at`, `suspended_by`, `suspension_reason` | Quién suspendió, cuándo y por qué |

**`store_modules`** — ajuste fino de visibilidad: `store_id`, `module_code`, `is_enabled`, quién lo cambió. Aquí es donde activas comisiones a una ferretería concreta aunque su plantilla no las traiga.

**`store_limits`** — ajuste fino de capacidad, misma idea: subirle el tope de productos a un cliente sin inventarle un plan.

### Resolución en cascada

Lo que vale es, en este orden:

```
ajuste de la tienda  →  si no existe, el plan  →  si no, la plantilla del tipo de negocio
```

Esto permite vender planes estándar y hacer excepciones puntuales, que es exactamente lo que pasa vendiendo en persona.

### Cobranza

**`platform_charges`** — lo que una tienda debe por un período.

| Columna | Notas |
|---|---|
| `store_id`, `subscription_id` | |
| `period_start`, `period_end` | Qué período cubre |
| `amount`, `currency_code` | Puede diferir del precio de lista: lo pactado manda |
| `due_date` | |
| `status` | `PENDING`, `PARTIAL`, `PAID`, `OVERDUE`, `CANCELLED` |
| `issued_at` | |

**`platform_payments`** — cada cobro registrado.

| Columna | Notas |
|---|---|
| `charge_id` | |
| `amount`, `paid_at` | Se admiten **pagos parciales**: en cobro presencial pasa constantemente |
| `method` | `CASH`, `TRANSFER`, `CHECK` |
| `receipt_number`, `notes` | |

No hay vendedores ni cobradores como entidades: el superadministrador vende, cobra y registra los pagos. Guardar quién hizo cada cosa cuando siempre es la misma persona no aporta nada, así que esas columnas no existen. Si algún día hay equipo, volverían apuntando a una tabla de personal de la plataforma, no a `users` — un vendedor de calle no necesita cuenta en el sistema que se le vende a las tiendas.

## 3. Estados y transiciones

```
TRIAL ──(vence sin pago)──> OVERDUE ──(el superadmin decide)──> SUSPENDED
  │                            ▲                                    │
  └──(se cobra)──> ACTIVE ─────┘                                    │
                     ▲                                              │
                     └──────────(se registra el pago)───────────────┘
```

- **`OVERDUE`** es informativo: el cargo venció, la tienda **sigue operando**. Es lo que aparece en la lista de mora.

  **Mora es cargo vencido, no cargo con saldo.** A quien se le acaba de emitir el mes le quedan cinco días para pagar: tiene saldo y no está en mora. Confundir las dos cosas hace que el panel cuente una tienda que la lista no muestra.

  Ese estado **no se mueve solo al pasar la fecha**: es un dato guardado, y los listados calculan la mora al vuelo con `due_date < CURRENT_DATE`. Quien los reconcilia es `refreshOverdueStatuses`, que marca los cargos vencidos, pone en `OVERDUE` a las suscripciones que los tengan y devuelve a `ACTIVE` a las que ya no. Conviene correrlo a diario; la generación del mes lo llama por su cuenta y el console tiene un botón en la pantalla de mora.

  Sin eso las dos cifras se desfasan en ambos sentidos: antes del vencimiento el panel puede contar una mora que no existe, y después puede no contar la que sí.
- **`SUSPENDED`** lo pone el superadministrador a mano. La suspensión automática rompe relaciones comerciales: tú conoces al cliente y sabes si es un despiste o una fuga.
- **La reactivación sí es automática** al registrar el pago que salda la deuda. Si no, se cobra y el cliente sigue bloqueado esperando a que alguien lo reactive a mano.

### Qué significa estar suspendida

**Bloqueo en el login**, con mensaje explícito de cuenta suspendida por falta de pago, **con una única excepción para el dueño**.

| Quién | Qué pasa al iniciar sesión |
|---|---|
| Empleados (`is_owner = false`) | Rechazo directo. No se emite token. Mensaje de cuenta suspendida |
| Dueño (`is_owner = true`) | Se emite un token **en modo restringido**: solo llega a la pantalla de suspensión y a la exportación de su histórico |

Lo que ve el dueño: el motivo, el monto adeudado, el período que cubre, y la posibilidad de descargar su histórico — ventas emitidas, cierres de caja, inventario y estados de cuenta.

Lo que **no** puede hacer nadie: ninguna operación de escritura, ninguna consulta operativa, ningún otro módulo.

El motivo de la excepción es que parte de esa información el negocio tiene obligación legal de conservar. Bloquearla del todo convierte una gestión de cobro en una discusión sobre secuestro de datos, que es una pelea que no interesa ganar.

**Implicación técnica:** el token del dueño en modo restringido necesita una marca propia (por ejemplo `restricted: true` en el payload) y un guard que rechace todo lo que no sea la pantalla de suspensión o la exportación. No basta con ocultarlo en la interfaz: si el token abre la API completa, la suspensión no existe.

## 4. Los planes

> Valores de arranque, revisables.

| | **Trial** | **Basic** | **Full** |
|---|---|---|---|
| Duración | 30 días | — | — |
| Sucursales | 1 | 1 | sin tope |
| Usuarios | 3 | 3 | sin tope |
| Productos | 200 | 500 | sin tope |
| Documentos/mes | 300 | sin tope | sin tope |
| Al vencer | bloquea | bloquea | bloquea |

**Techo de módulos:**

- **Basic — opera:** ventas y punto de venta, caja, clientes, catálogo e inventario.
- **Full — administra y crece:** todo lo de basic más compras y proveedores, contabilidad y finanzas, gastos, comisiones, recursos humanos, entregas, multi-sucursal y reportes avanzados.

El criterio es que **basic sirva para vender y full para administrar**. Por eso inventario entra en basic: todos los negocios que cubre el producto venden mercadería, y un POS sin control de existencias no le sirve a ninguno.

Trial da acceso al techo de full, con límites pequeños. Es la mejor demostración y el vendedor enseña todo.

## 5. Stacks por tipo de negocio

Plantillas que se precargan al dar de alta la tienda y luego ajustas.

| Tipo de negocio | Módulos sugeridos |
|---|---|
| **Ferretería** | Ventas, caja, clientes, catálogo, inventario, compras, proveedores |
| **Farmacia** | Ventas, caja, clientes, catálogo, inventario (con lotes y vencimiento), compras, proveedores |
| **Tienda de ropa** | Ventas, caja, clientes, catálogo, inventario (con variantes de talla y color), compras |
| **Tienda de calzado** | Ventas, caja, clientes, catálogo, inventario (con variantes de talla y modelo), compras |
| **Restaurante / cafetería** | Ventas, caja, catálogo, inventario, compras, entregas |
| **Distribuidora** | Ventas, caja, clientes, catálogo, inventario, compras, proveedores, entregas, comisiones |

Son sugerencias, no restricciones: el superadministrador puede encender o apagar cualquier módulo por tienda.

**Todos venden mercadería con inventario.** El producto no cubre negocios de servicios con agenda —barberías, salones, talleres—: no hay módulo de citas ni forma de reservar horas. Si algún día se abre esa vertical, sería un módulo nuevo, no un ajuste de plantilla.

## 6. Flujo de venta y cobro

**Alta**: se elige el tipo de negocio → se precargan los módulos sugeridos → se ajusta lo que haga falta → se asigna plan y precio pactado.

**Ciclo**: mensual y por adelantado. El cargo se genera al inicio del período y vence a los 5 días. Pasada esa fecha, la tienda entra en `OVERDUE` y aparece en la lista de mora.

**Cobro**: se registra el pago con su número de recibo, en el momento o después. Al saldar el cargo, la reactivación es inmediata.

**Suspensión**: el superadministrador revisa la lista de mora —tienda, días vencida y monto— y suspende a quien decida.

## 7. Vistas que necesita el superadministrador

- **Mora**: quién debe, cuánto, desde cuándo y de quién es la ruta. Es la que dispara la suspensión y el motivo principal de todo este módulo.
- **Estado de cuenta por tienda**: para cuando el cliente discuta si pagó.
- **Recaudación del período**: cuánto entró y con qué formas de pago.
- **Cartera**: tiendas por plan y por estado.

## 8. Cómo accede el superadministrador

Por **rutas de administración separadas**, protegidas con `PlatformAdminGuard`, que exige un rol de alcance `SYSTEM`. No por una excepción dentro del guard de tienda: un `if (esSuperadmin) return todo` dentro del aislamiento multi-tenant es justo la condición que un día falla abierta y expone todos los negocios a la vez.

El resolver de `billing` lleva `@UseGuards(GqlAuthGuard, PlatformAdminGuard)`. Un usuario con rol `STORE` que intente consultar la cartera recibe *"Esta operación es exclusiva del personal de plataforma"*.

## 8.1 Cómo se aplica el bloqueo

`SuspensionService.check()` se ejecuta en el login y en cada rotación de tokens —así, una tienda suspendida (o que acaba de pagar) lo nota sin volver a iniciar sesión.

Si la sesión queda restringida, el access token lleva `rst: true` y **`GqlAuthGuard` rechaza todo por defecto**, salvo los handlers marcados con `@AllowSuspended()`. La lista de excepciones es corta y explícita, de modo que un resolver nuevo queda bloqueado sin que nadie tenga que acordarse: si la restricción dependiera de marcar lo prohibido, el primer olvido dejaría operar a un cliente suspendido.

Hoy la única excepción es `mySuspension`, que devuelve el motivo, el saldo y el vencimiento más antiguo. El contacto para regularizar se escribe en el propio motivo de la suspensión.

## 9. Frontera con `store_settings`

`store_settings` ya tiene banderas como `commission_enabled` o `allow_credit_sales`. No deben mezclarse con `store_modules` aunque se parezcan:

- **`store_settings`** son **preferencias del negocio** — el dueño las cambia.
- **`store_modules`** es **lo que se le vendió** — solo el superadministrador las cambia.

Si se mezclan, el cliente termina activándose módulos que no pagó.

## 9.1 Decisiones ya tomadas

- Suscripción **por tienda**, no por cuenta.
- Suspensión = **bloqueo en el login**, con acceso restringido del dueño a su histórico.
- Cobro **100 % presencial**, sin pasarela de pagos en línea.
- **Suspender es manual**; **reactivar al cobrar es automático**.
- El superadministrador entra por **rutas de plataforma separadas**.
- Tres planes: **trial, basic y full**, con la visibilidad de módulos determinada por el tipo de negocio y ajustable tienda a tienda.

## 10. Supuestos que conviene confirmar

Estos valores se tomaron por defecto para cerrar el modelo:

1. **Ciclo mensual por adelantado**, vencimiento a 5 días.
2. **El superadministrador registra el pago** tras cobrarlo.
3. **Límites de basic**: 1 sucursal, 3 usuarios, 500 productos.
4. **Trial de 30 días** con el techo de full y límites pequeños.

Cambiarlos no altera el modelo de datos, solo los valores de los catálogos.

## 11. Qué falta por definir más adelante

- Precios concretos por plan.
- Si se factura formalmente a los clientes de Nicore (los cargos de plataforma no son las ventas del negocio: son tablas distintas).
- Personal de cobranza, si algún día el volumen exige delegar en un equipo.
- Descuentos y promociones comerciales.
