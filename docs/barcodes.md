# Códigos de barras

## El lector no se integra

Conviene decirlo primero porque genera trabajo imaginario: **un lector de códigos
de barras no requiere ninguna integración con el backend**. Se conecta por USB y
emula un teclado. Escanea, escribe los dígitos en el campo que tenga el foco y
manda un Enter. Para el servidor es exactamente igual que si el cajero tecleara
el código a mano.

No hay driver, ni SDK, ni endpoint especial, ni nada que instalar del lado del
servidor. Lo único que el backend le debe al lector es que **la búsqueda sea
exacta y resuelva en un viaje**: el cajero pasa treinta productos seguidos y si
cada uno son tres consultas, la caja se arrastra.

Distinguir el escaneo del tecleo —el lector escribe veinte caracteres en
milisegundos, una persona no— y mantener el foco en el campo es trabajo del
cliente, no de aquí.

## Un producto tiene varios códigos

`product_variants.barcode` era una columna: cabía uno solo. En la tienda no es
así:

- El proveedor cambia el empaque y el mismo producto empieza a llegar con código
  nuevo. El viejo sigue en el estante durante meses.
- Se compra lo mismo a dos distribuidores, cada uno con su código.
- Se quiere el código del fabricante **y** uno interno propio.

Con una sola columna hay que elegir cuál funciona, y el otro le da "producto no
encontrado" al cajero con la fila esperando.

Por eso los códigos viven en `product_barcodes`, uno por fila. La columna se
movió en lugar de quedarse como "el principal" junto a la tabla: el mismo dato
en dos sitios se desincroniza, y aquí eso significa escanear un código y ver en
pantalla otro distinto.

## Las dos reglas

Las sostiene la base, no el servicio:

| Índice | Qué garantiza | Por qué |
|---|---|---|
| `uq_barcode_por_tienda` sobre `(store_id, barcode)` | Un código resuelve a una sola variante dentro de la tienda | Si apuntara a dos, el escaneo sería ambiguo y no habría qué cobrar |
| `uq_barcode_principal_por_variante` sobre `(product_variant_id) WHERE is_primary` | Un solo código principal por variante | Es el que se muestra y el que se imprimiría |

El primero es **por tienda, no global**, y eso es deliberado: el código de
fábrica de la Maseca lo tienen mil tiendas. Dos tiendas distintas pueden —y
deben poder— registrar el mismo código.

## El escaneo

`variantByBarcode(barcode)` resuelve el código a su variante. Va contra el índice
único, así que es coincidencia exacta: sin `ILIKE`, sin comodines, sin
normalizar.

El alcance entra en el `where`, como en todo el proyecto: un código que existe en
otra tienda devuelve "no encontrado", no el producto ajeno. Ver
[multi-tenant.md](./multi-tenant.md).

```ts
const found = await this.barcodeRepo.findOne({
  where: { barcode, storeId: In(scope.effectiveStoreIds) },
  relations: { productVariant: { product: true, unit: true } },
});
```

## El campo `label`

Es una nota de por qué existe ese código —"empaque anterior", "proveedor X"—.
Sirve para saber cuál se puede dar de baja cuando el empaque viejo deje de
circular. Sin eso, dentro de un año hay tres códigos por producto y nadie
recuerda cuál sigue vivo.

## Venta por peso

No necesita nada nuevo. La pulpería vende libra de arroz así: la persona pesa en
una balanza corriente, lee "1,5 libras" y **teclea 1,5**. El sistema multiplica
por el precio de la libra.

Eso ya lo soportan `units.decimal_allowed` y `sale_items.quantity numeric(15,3)`.
Lo único pendiente es del cliente: que el campo de cantidad acepte decimales y no
fuerce enteros.

## Lo que se dejó fuera, y por qué

### Códigos de balanza

Una balanza etiquetadora imprime una etiqueta cuyo código **no identifica un
producto**: lleva el artículo y el peso embebidos, y cambia con cada pesada.

```
20 | 12345 | 01250 | 8
 ↑     ↑       ↑     ↑
 │     │       │     └─ dígito de control
 │     │       └─────── 1,250 kg (o el importe, según la balanza)
 │     └─────────────── artículo 12345
 └───────────────────── prefijo de uso interno
```

Buscarlo tal cual en la tabla nunca lo encuentra: hay que parsearlo antes.

**No se implementó porque no es el mercado.** Esas balanzas cuestan entre 400 y
1.500 dólares y hay que programarles los artículos uno por uno. Las tiene un
supermercado de cadena, que no es cliente de este producto. Ninguno de los seis
giros soportados —ferretería, farmacia, ropa, calzado, restaurante,
distribuidora— vende al peso en mostrador.

Si algún día entra un supermercado, agregarlo **no rompe nada**: es parsear la
cadena antes de buscarla, y el artículo que sale del parseo se busca en
`product_barcodes` como cualquier otro código. No toca productos ni ventas. Las
tres trampas a resolver ese día, anotadas para no repensarlas:

1. La cantidad tiene que ser el peso. Registrar 1 descuadra el inventario 250
   gramos en cada venta.
2. Con precio embebido, el `total` de la línea es el de la etiqueta —que
   `sale_items.total` sea columna propia lo permite—. Si se recalcula como
   `cantidad × precio`, el ticket no cuadra con lo que el cliente lleva pegado
   en el paquete.
3. El formato varía por marca de balanza, así que prefijos y posiciones tienen
   que ser configuración de la tienda.

### Impresión de etiquetas

Casi nada de esto es backend: el diseño de la etiqueta, el ZPL y hablar con la
impresora térmica viven en el cliente. Lo único del servidor sería generar un
código interno con su dígito de control —el rango EAN-13 con prefijo 20-29 es de
uso interno justamente para eso—, y son veinte líneas el día que haga falta.

Además nadie del mercado objetivo tiene la impresora. El caso más fuerte es la
ropa importada, que llega sin código, pero en la práctica se etiqueta a mano o
con etiquetadora de precios.

## Cambios en el modelo

| Cambio | Motivo |
|---|---|
| Tabla `product_barcodes` | Varios códigos por variante |
| `product_variants.barcode` eliminada | Un solo dueño del dato |
| `variantByBarcode` | La consulta del escaneo, acotada por tienda |
