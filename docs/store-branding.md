# 🎨 La personalización de la tienda

Los colores y la tipografía con los que se pinta la aplicación de cada tienda.
Tres campos: color de marca, color de los botones y una de seis letras.

## Tabla propia, no una columna más en `store_settings`

`store_settings` guarda cómo **opera** la tienda: qué impuesto aplica, qué lista
de precios usa, si exige referencia al cobrar. Todo eso cambia cuánto se cobra y
qué se registra.

La apariencia no cambia nada de eso, y se lee en un sitio distinto: **en cada
carga de página**, antes de pintar, para cualquier usuario de la tienda —no solo
para el dueño—. Meterla en `store_settings` obligaría a traerse la
configuración operativa entera para saber de qué color va una barra lateral.

```sql
CREATE TABLE store_branding (
  id            uuid PRIMARY KEY,
  store_id      integer NOT NULL UNIQUE REFERENCES stores(id) ON DELETE CASCADE,
  primary_color varchar(7)  NOT NULL DEFAULT '#4a3aff',
  button_color  varchar(7)  NOT NULL DEFAULT '#4a3aff',
  font_family   varchar(32) NOT NULL DEFAULT 'geist'
);
```

`UNIQUE` sobre `store_id`: una tienda tiene una apariencia, no una lista. La
migración deja sembrada una fila por tienda existente con los valores de Nicore,
y `find()` crea la que falte al vuelo — así ninguna pantalla tiene que saber
distinguir «no personalizó» de «no existe la fila».

## Quién lee y quién escribe

Es el único módulo de configuración donde **la lectura no es solo del dueño**:

| Operación | Guardas |
|---|---|
| `storeBranding` | `GqlAuthGuard`, `TenantGuard` |
| `updateStoreBranding` | + `StoreOwnerGuard` |
| `resetStoreBranding` | + `StoreOwnerGuard` |

Un vendedor no configura nada, pero **necesita leerlo**: es quien está frente al
punto de venta, y si no pudiera consultarlo vería la tienda con los colores de
Nicore mientras el dueño la ve con los suyos. Escribir sí queda en el dueño,
como el resto de la configuración.

## Qué se valida y qué no se deja configurar

El color entra contra `/^#[0-9a-fA-F]{6}$/` y se guarda en minúsculas; la letra
contra la lista cerrada de seis (`FONT_FAMILIES`). No es una lista abierta
porque cada una hay que declararla en el frontend para que exista su
`@font-face`: un valor libre guardaría una fuente que nadie puede pintar.

**El color del texto que va encima no se guarda: se calcula** por luminancia
WCAG, en el frontend, en el momento de pintar. Es la decisión de diseño que
sostiene todo lo demás — ver [brand.md del frontend](../../post-webapp/docs/brand.md).
Dejar elegir el color del texto es dejar construir una tienda ilegible, y quien
la construye no suele enterarse hasta que un cliente no puede leer su total.

Se **avisa** por debajo de 4.5:1 pero **no se bloquea**: es la marca del
negocio y la decisión es del dueño. Lo que no se le puede dar es la sorpresa.

## El fondo es una lista cerrada, los colores no

Los dos colores se escriben libres; el fondo se elige entre cinco: `white`
(el de por defecto), `gray`, `dark`, `black` y `system`.

No es una inconsistencia. Un color de marca **solo pinta acentos**: si sale
feo, sale feo un botón. El fondo **arrastra todo lo demás** —los textos, los
bordes, las superficies de las tarjetas, las sombras se calculan contra él—, y
un fondo a media luz, un azul medio o un beige, deja la aplicación sin
contraste en ningún sitio y sin forma de arreglarlo desde dentro. Cinco juegos
de neutros ya probados en vez de dieciséis millones de maneras de romperlo.

`system` sigue lo que tenga el aparato, que era el comportamiento anterior y
alguien lo quiere; los otros cuatro **mandan sobre el aparato**, que es
justamente lo que se pidió: poder dejar la tienda en blanco aunque el equipo
esté en modo oscuro.

## Volver atrás

`resetStoreBranding` no borra la fila: delega en `update` con los valores de
Nicore. Así el cambio queda auditado igual que cualquier otro, y no hay dos
caminos distintos para escribir la misma tabla.

Ver también: [store-config.md](./store-config.md) para el resto de la
configuración de la tienda, y [standards.md](./standards.md) para el patrón de
módulo que sigue este.
