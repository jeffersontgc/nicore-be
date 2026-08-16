# 📊 Paneles

Consultas de agregación para el panel del console y el de la tienda.

> **Estado: console implementado y verificado.** Las cinco consultas del console
> funcionan contra datos reales. El panel de tienda está por escribir.

## Un módulo sin entidades

`src/dashboards/` no tiene carpeta `entities/` ni `TypeOrmModule.forFeature`. Es
deliberado y es la única excepción a [standards.md](./standards.md):

- **No gobierna ninguna tabla.** Son agregaciones sobre tablas de `stores`,
  `subscriptions` y `billing`. Registrar aquí esas entidades solo para leerlas
  daría a entender que este módulo manda sobre ellas, y no manda: solo mira.
- **Se resuelve con SQL directo** contra el `DataSource`. Un `GROUP BY` con
  varios `FILTER` es legible en SQL e ilegible armado con el query builder.

```
src/dashboards/
├── dashboards.module.ts
├── dto/console-dashboard.args.ts
├── models/console-dashboard.ts
├── resolvers/console-dashboard.resolver.ts
└── services/console-dashboard.service.ts
```

## Por qué está partido

Una sola consulta que devuelva todo obliga a traer doce meses de histórico para
pintar cuatro números. Se partió en una **portada corta** y **sub-páginas**: cada
sección se pide cuando se abre.

| Consulta | Para |
|---|---|
| `consoleOverview` | La portada: cartera, cobranza del mes, mora y trials |
| `consolePortfolio` | Cartera por plan, por estado y por giro |
| `consoleCollections(from, to)` | Cobranza de un rango, con formas de pago |
| `consoleGrowth(months)` | Serie mensual de altas, bajas, emitido y cobrado |
| `consoleTrialsEnding(days)` | A quién hay que llamar esta semana |

Todas van detrás de `GqlAuthGuard` + `PlatformAdminGuard`.

El detalle de la mora no está aquí: ya existe `overdueStores` en `billing`. La
portada solo trae el resumen para no duplicar la consulta.

## La zona horaria no es opcional

Postgres corre en UTC y Nicaragua es UTC−6. **Todo lo que agrupa por fecha
convierte** a `config.timezone` (`PLATFORM_TIMEZONE`, por defecto
`America/Managua`).

Es la zona de Nicore, no la de una tienda: se trata de su propia cobranza.

Sin convertir, un cobro registrado a las 7 de la noche del último día del mes
cae en el mes siguiente y la recaudación sale mal **sin lanzar ningún error**.
Comprobado con un pago el `2026-09-01T02:00:00Z`, que en Managua es el
`2026-08-31 20:00`:

```
AGOSTO     collected: 611   (500 + 111)   ← cae aquí, correcto
SEPTIEMBRE collected: 0
```

## Emitido y cobrado son dos preguntas

No tienen por qué coincidir, y mostrar solo uno hace creer que falta plata
cuando lo que hay es desfase.

| Campo | Se mide por | Responde |
|---|---|---|
| `charged` | `period_start` del cargo | Cuánto facturé de este período |
| `collected` | `paid_at` del pago | Cuánto entró en este período |
| `pending` | `amount - paid_amount` | Cuánto falta de lo emitido |

Se cobra en agosto lo emitido en julio. Es normal y el panel tiene que
mostrarlo, no esconderlo.

## El recurrente usa lo pactado, no el precio de lista

`monthlyRecurring` suma `agreed_price` y solo cae a `plans.reference_price` si
no se pactó nada. La venta es presencial y el precio se negocia: el precio de
lista miente sobre lo que de verdad entra cada mes.

Cuenta solo las suscripciones vivas —`TRIAL`, `ACTIVE`, `OVERDUE`—. Una tienda
suspendida sigue siendo cartera pero no está pagando; sumarla infla el número.

## Los tres cortes son la misma población

En `consolePortfolio`, `byPlan`, `byStatus` y `byBusinessType` cortan **el mismo
conjunto**, así que sus sumas tienen que coincidir con `total`.

Esto se rompió durante el desarrollo: `total` salía de `byPlan`, que excluía las
suspendidas, y decía 3 mientras el desglose de abajo sumaba 4. Un número de
cabecera que contradice su propio desglose destruye la confianza en el panel
entero.

Ahora `total` se deriva de `byStatus`, y en `byPlan` el `store_count` cuenta
todas mientras `monthly_value` filtra solo las vivas.

## La serie mensual no tiene huecos

`consoleGrowth` genera los meses con `generate_series` y pega las métricas con
`LEFT JOIN`. Un mes sin actividad aparece en cero:

```
2026-03  altas:1  bajas:0  emitido:0     cobrado:0
2026-04  altas:0  bajas:0  emitido:0     cobrado:0     ← existe, en cero
2026-05  altas:1  bajas:0  emitido:0     cobrado:0
2026-06  altas:0  bajas:0  emitido:500   cobrado:200
```

Si el mes vacío desapareciera, el gráfico dibujaría una recta entre marzo y mayo
y sugeriría una continuidad que no existió.

## Rendimiento

### DataLoader: no aplica aquí

DataLoader resuelve el problema N+1 de GraphQL: cuando un `@ResolveField`
carga la relación de cada elemento de una lista, cincuenta productos disparan
cincuenta consultas por su categoría. DataLoader las agrupa en una.

**Este módulo no tiene ese problema.** Son consultas de agregación que devuelven
escalares y filas ya unidas; no hay resolución por elemento que batchear.
Montarlo aquí agregaría maquinaria que no agrupa nada.

De hecho **el proyecto entero no tiene ni un `@ResolveField`** hoy: las
relaciones se cargan con `relations` en el servicio y GraphQL solo lee el objeto
ya materializado.

Dónde sí hará falta, y conviene tenerlo escrito para cuando llegue:

- El día que una entidad exponga una relación con `@ResolveField` en vez de
  cargarla en el servicio — `Sale.customer`, `Product.category`,
  `Store.subscription`.
- Ahí, una lista de 50 elementos dispara 50 consultas y DataLoader las vuelve
  una, con caché por petición.

Mientras las relaciones se carguen en el servicio, el problema no existe.

### Un viaje menos por carga

`overview()` calculaba "hoy" con un `SELECT` a Postgres antes de lanzar el lote
de consultas. Eso costaba **un viaje en serie**: la carga del panel eran dos
etapas —esperar la fecha, después las cinco consultas— en lugar de una.

Ahora se calcula en Node con `Intl.DateTimeFormat('en-CA', { timeZone })`, que
da `YYYY-MM-DD` y usa la misma base IANA que Postgres. Verificado: ambos
devuelven la misma fecha para `America/Managua`.

Contra una base local no se nota —el viaje son décimas de milisegundo— pero
contra una base remota es la latencia de red completa, en cada carga del panel.

### Las cinco consultas van en paralelo

`overview()` las lanza con `Promise.all`, así que el tiempo total es el de la
más lenta y no la suma. Medido en local con la base vacía:

```
consoleOverview       mediana 10ms
consolePortfolio      mediana  7ms
consoleCollections    mediana  8ms
consoleGrowth         mediana  7ms
consoleTrialsEnding   mediana  6ms
```

### Índices: todavía no

Las consultas filtran por `platform_charges.period_start`, `due_date` y
`stores.created_at`, que no tienen índice. **Es deliberado.**

`platform_charges` crece una fila por tienda y por mes: quinientas tiendas
durante cinco años son treinta mil filas. Un recorrido secuencial sobre eso es
instantáneo, y un índice que no se necesita cuesta escritura y mantenimiento.

Cuando el volumen lo pida, los candidatos son `(period_start)` y
`(status, due_date)`. `platform_payments.paid_at` y
`store_subscriptions.status` ya están indexados desde el esquema inicial.

### Caché

No hay. El panel lo consulta una persona, y el dato que mira es cuánto le deben
**hoy**: servirlo de una caché de cinco minutos ahorra poco y arriesga que
registre un cobro y el número no cambie. Si algún día hay equipo de cobranza,
Redis ya está disponible y treinta segundos sobre `consoleOverview` sería lo
primero.

## Panel de tienda

Por escribir. Va en el mismo módulo, con su propio servicio y resolver, y
**acotado por `TenantScope`** en vez de `PlatformAdminGuard`.

Las reglas de agrupación por fecha son las de
[sales-history.md](./sales-history.md), que son distintas de estas: allí la zona
horaria es la de la tienda (`store_settings.timezone`), no la de la plataforma.
