# 🖨️ Los aparatos del mostrador

Impresoras de tickets y de etiquetas, lectores de códigos, básculas, gavetas y
visores. Lo que hay enchufado en cada tienda, qué sabemos manejar, y qué hacer
cuando algo no funciona.

## Lo que este módulo **no** hace

No habla con ningún aparato, y no puede.

Un navegador no empareja una impresora térmica. No es una limitación que se
esquive con más código:

- **Web Bluetooth solo habla BLE (GATT).** Casi toda térmica —y todas las de
  mostrador— usan **Bluetooth clásico con perfil de puerto serie**, que el
  navegador ni ve.
- **WebUSB** no puede reclamar un aparato que el sistema ya tiene tomado con su
  propio controlador, que es lo normal en Windows con una impresora instalada.
- **Web Serial** existe, pero solo en Chrome de escritorio y detrás de un
  permiso por sesión: no sirve para un mostrador que se abre por la mañana y no
  se toca hasta la noche.

Lo que sí funciona hoy en el navegador es el **lector de códigos**, porque no
hay nada que emparejar: se comporta como un teclado y escribe en el campo que
tenga el foco.

Así que el emparejamiento de verdad lo hará el proceso nativo de Tauri. Lo que
guarda este módulo es **qué hay y qué pasó**, que es lo que sobrevive a que la
aplicación cambie de envoltorio.

### El contrato con el proceso nativo

`post-webapp/apps/store/lib/device-bridge.ts` declara cuatro funciones y no las
implementa: `discover`, `pair`, `probe` y `printTest`. Cuando la aplicación
corra dentro de Tauri, el proceso nativo publicará `window.__nicoreDevices` con
ellas y todo lo de arriba empieza a funcionar **sin tocar ninguna pantalla**.

Mientras tanto, la pantalla detecta que no hay puente y lo dice con todas las
letras, en vez de fingir una búsqueda que nunca encuentra nada. Y ofrece el
camino que sí funciona en los dos sitios: registrar el aparato a mano
eligiéndolo del catálogo. **Emparejar es una comodidad; poder trabajar, no.**

Si hay puente se resuelve con `useSyncExternalStore` y no leyendo `window` en el
render: en el servidor `window` no existe, y leerlo al pintar hace que el
servidor y el cliente generen árboles distintos.

## Tres tablas y una separación que decide el diseño

**`device_models` es de la plataforma, no de la tienda.** Que una Epson TM-T20
hable ESC/POS es cierto en todas partes, y si cada tienda guardara su copia,
arreglarlo para una no lo arreglaría para nadie más.

**`store_devices` es lo que cada tienda tiene enchufado.** Apunta al modelo del
catálogo cuando se reconoce, y **puede no apuntar a ninguno**: un aparato
desconocido se registra igual y se usa a ciegas. Negarse a guardarlo dejaría al
dueño sin poder trabajar hasta que alguien añada su marca.

**`device_reports` es lo que no funcionó.** Es el camino de vuelta: la tienda
avisa, el súper administrador lo ve, y de ahí sale una entrada nueva en el
catálogo. Sin esto, un aparato sin soporte es un callejón sin salida y el dueño
acaba comprándose otro.

## El catálogo

44 modelos sembrados: las Epson, Bixolon y Star de las cadenas; las clonas de 58
y 80 mm del mercado —que son casi todas la misma placa con otra etiqueta—; los
lectores que se comportan como teclado; las básculas Torrey y Rhino de puerto
serie; gavetas y visores.

**Está sembrado como `SUPPORTED` lo que habla un protocolo estándar**, no lo que
alguien probó una a una. Es honesto: una térmica ESC/POS de 80 mm funciona
porque el protocolo es el mismo, no porque tengamos esa marca en la oficina. Lo
que se aparta del estándar va como `PARTIAL` con la razón en las notas —la
Epson TM-U220 es de impacto y no hace códigos QR; por BLE la impresión es mucho
más lenta— y lo que no se conoce entra por un reporte.

`match_patterns` es lo que permite reconocer un aparato solo: los nombres que
anuncia por Bluetooth y los `VID:PID` con que se presenta por USB. El puente
manda lo que encontró, `identifyDevice` devuelve los candidatos, y emparejar
pasa de escribir la marca a mano a elegir de una lista corta.

## Quién puede qué

| Operación | Guardas |
|---|---|
| `deviceCatalog`, `identifyDevice`, `storeDevices` | inquilino |
| `recordDeviceProbe`, `reportDeviceProblem` | inquilino |
| `saveStoreDevice`, `removeStoreDevice` | + dueño |
| `deviceReports`, `deviceModels`, `resolveDeviceReport`, `saveDeviceModel` | súper administrador |

**Probar y reportar no piden dueño**, y no es un descuido: probar la impresora
es lo primero que hace un cajero cuando el ticket no sale, y quien se topa con
el problema es quien está cobrando. Pedirle que espere al dueño para avisar es
asegurarse de que el aviso no llegue nunca.

## Cuatro decisiones que no se ven en la firma

**Un solo predeterminado por tipo y sucursal**, garantizado por un índice único
parcial y no por una comprobación en el servicio: entre comprobar y escribir
cabe otra petición, y acabarían dos. Bajar el anterior y subir el nuevo van en
la misma transacción, porque un fallo a medias dejaría a la tienda sin ninguno.

**El primero de su tipo queda como predeterminado sin pedirlo.** Es lo que
espera quien acaba de enchufar su única impresora, y ahorra un paso que solo se
entiende cuando hay dos.

**Al corregir solo se toca lo que vino.** Un campo omitido significa «no lo
cambies», no «bórralo». Antes se asignaba todo, así que editar el nombre sin
reenviar el identificador le borraba la MAC al aparato y dejaba de poder
encontrarse — lo cazó la auditoría.

**Quitar desactiva, no borra.** Los reportes apuntan al aparato, y un reporte
que dejara de decir de qué hablaba no sirve para trabajar el soporte. Por lo
mismo, el reporte **copia** la marca y el modelo en vez de solo referenciarlos.

## El reporte

El síntoma pide **veinte caracteres**. No es burocracia: «no imprime» no le
sirve a quien va a trabajar el soporte, y pedir un poco más obliga a decir qué
pasó de verdad. El diagnóstico del equipo —sistema, versión, el último error del
aparato— se adjunta solo, para no tener que pedirlo por teléfono.

**Cerrar un reporte pide nota; moverlo a «en curso», no.** Quien lo abrió tiene
que poder leer en qué quedó: un «no se va a soportar» sin motivo es lo que hace
que la siguiente vez no reporten nada y se compren otra máquina.

## Las dos pantallas

**En la tienda**, `/configuracion/dispositivos`: emparejar, registrar a mano,
marcar el predeterminado, probar y reportar.

**En el console**, `/dispositivos`: la otra mitad. Arriba la cola de reportes,
abajo el catálogo. Son dos bloques y no dos páginas porque el trabajo va de uno
al otro sin parar: se lee el reporte, se pulsa **«Añadir al catálogo»** —que
copia la marca y el modelo que ya venían escritos, para no transcribir a mano lo
que se tiene delante— y se cierra con la nota que la tienda va a leer.

Lo que entra así queda como **`PARTIAL`**, no como «funciona»: se añadió porque
alguien lo pidió, no porque se haya probado. Subirlo a `SUPPORTED` es una
decisión aparte.

Dos detalles que se decidieron mirando el flujo, no la pantalla:

- **Se entra viéndolo todo, no solo lo sin revisar.** Con el filtro en «sin
  revisar», marcar «lo estoy viendo» hacía desaparecer la fila justo al empezar
  a trabajarla, y había que cambiar de filtro para poder cerrarla. El servidor
  ya devuelve los abiertos arriba.
- **Cerrar pide la nota ahí mismo**, en un panel bajo la fila y no en un
  diálogo: es una frase, y levantar una capa encima para escribir una frase es
  más ceremonia que ayuda.

## La auditoría

```bash
yarn audit:dispositivos   # con el servidor levantado
```

Treinta y cuatro comprobaciones que recorren el camino entero: la tienda
empareja, prueba, falla y reporta; el súper administrador lo ve, añade el modelo
que faltaba y cierra con una nota. Más los invariantes —nunca dos
predeterminados del mismo tipo, ningún reporte cerrado sin nota, ningún aparato
apuntando a un modelo que no existe— y que una tienda no pueda tocar el
catálogo ni ver la cola de todos.
