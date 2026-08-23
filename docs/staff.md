# Personal

El expediente de quien trabaja en la tienda, y el reloj de asistencia.

## Qué había y qué faltaba

Catorce entidades desde el diagrama inicial —fichas, cargos, contratos, sueldos,
horarios, asistencia, permisos, papeles, historial— y **cuatro consultas de
lectura**. Ninguna mutación: no se podía dar de alta a nadie, ni fichar una
entrada, ni autorizar un permiso.

## El expediente no se borra

Nadie se elimina. `TERMINATED` es un estado, y la ficha se queda entera con sus
contratos, sus jornadas y sus permisos. Es la diferencia entre poder contestar
"¿quién atendía el mostrador en marzo?" y no poder — y entre poder emitir una
constancia laboral y no poder.

Por eso el directorio **abre en quien está trabajando** y no en todos: la lista
completa incluye a quien salió hace dos años, y esa no es la lista con la que
alguien entra un martes.

## Terminar a alguien le quita el acceso

`setEmployeeStatus` a `TERMINATED` hace, en la misma transacción:

- pone la fecha de salida,
- **desactiva la cuenta de usuario enlazada**,
- cierra el contrato vigente,
- cierra el plan de comisión,
- cierra las asignaciones de sucursal.

El primero es el que importa. Alguien despedido cuya cuenta sigue activa **puede
entrar al punto de venta y vender**, y eso se descubre en el conteo de caja, no
en la pantalla de personal. La interfaz lo advierte antes de confirmar, con esas
palabras.

Registrar a una persona, en cambio, **no le da acceso**: son dos cosas distintas
—el expediente es de la tienda, la cuenta es de quien la usa— y no todo el que
trabaja acá necesita vender.

## Asistencia

`employeeCheckIn` / `employeeCheckOut`, con un índice único parcial
(`idx_attendance_open_shift`) que impide dos turnos abiertos a la vez.

**Diez minutos de gracia antes de `LATE`.** Sin margen, quien entra un minuto
tarde por el tráfico queda igual que quien llega media hora después, y el dato
deja de servir para nada.

**Lo trabajado y lo extra se calculan en SQL contra el horario**, no en el
cliente: son la base de un pago y no pueden depender del reloj del navegador.

### El turno que nadie cerró

Un turno abierto de un día anterior **no es un dato, es un error**: alguien fichó
la entrada y nadie fichó la salida, así que esas horas no cuentan. La pantalla lo
marca en rojo, lo cuenta aparte y pone el botón de cerrarlo en la misma fila —
quien lo nota es quien puede arreglarlo.

Corregir a mano guarda **quién lo cambió y por qué**. Un registro de horas que
cualquiera puede reescribir sin huella no sirve para discutir un pago de horas
extra, que es exactamente para lo que se usa.

## Horario

Siete filas por persona, la semana **empezando en lunes** como se lee un horario
de trabajo. Un día de descanso **se marca**, no se deja en blanco: en blanco es
ambiguo —"descansa" o "no lo llené"— y de esa diferencia depende que faltar un
domingo sea una ausencia o no.

Sin horario, ninguna jornada puede marcarse como tarde y ninguna hora cuenta como
extra: el sistema no tiene con qué comparar. La pantalla lo dice en vez de
callarlo.

## Permisos

`PENDING → APPROVED | REJECTED | CANCELLED`. El tipo de permiso decide **si esos
días se pagan** (`is_paid`) y **si hay que autorizarlos**
(`requires_approval`) — los dos van en la lista y no dentro del formulario,
porque quien autoriza necesita saberlo antes de decir sí.

Rechazar **exige motivo** (mínimo cuatro caracteres) y el motivo se **añade** al
del solicitante en vez de sustituirlo, así que la fila conserva las dos mitades
de la conversación. Un "no" sin explicación es lo que hace que la siguiente vez
la persona no pida permiso y simplemente falte.

## Todo lo relativo a "hoy" va en la zona de la tienda

La antigüedad, los días que le quedan al contrato, si un sueldo está vigente, si
un papel caduca pronto, si alguien está fichado, si hoy está de permiso: **17
apariciones de `CURRENT_DATE`** que eran UTC. Hacían que "vence en 20 días" se
leyera 19, y que un contrato que vence hoy apareciera como vencido ayer durante
las últimas seis horas de cada día en Nicaragua.

Todas usan ahora `(CURRENT_TIMESTAMP AT TIME ZONE $2)::date`, con la zona como
**parámetro enlazado** y no interpolada en el texto de la consulta.

## Las vistas

Un fragmento compartido (`summarySelect`) con catorce `LEFT JOIN LATERAL`, y el
**mismo `where` para las filas y para los totales**. Es lo que garantiza que el
"1–25 de 48" y la nómina del encabezado hablen del mismo conjunto.

Todo lo que depende del momento se calcula en el servidor —`tenureMonths`,
`contractDaysLeft`, `daysToExpiry`, `isClockedIn`, `isOnLeaveToday`— para que el
cliente no pueda discrepar.

### Un contador que no cuadraba con su lista

`pendingLeaveCount` se calcula **por persona, sin acotar al rango**; la lista de
permisos sí lo acotaba. El encabezado decía "2 permisos esperan respuesta", se
entraba y aparecía uno: el otro era del jueves siguiente, fuera de un rango que
termina hoy.

La pantalla de permisos **ignora el rango cuando muestra los pendientes**. Un
permiso que espera respuesta es una tarea, no un informe, y casi siempre es para
la semana que viene.

## Nómina del mes

`sum(base_salary)` de los sueldos base vigentes. **Los viáticos y bonos no
entran**: son conceptos aparte, y sumarlos daría una cifra que no cuadra con
ninguna planilla. La ficha de cada persona sí muestra el total de lo que cobra,
concepto a concepto.

## Alcance

`StoreOwnerGuard` también en las lecturas: la ficha expone sueldos, y un vendedor
no tiene por qué ver lo que cobra el resto. Ocultar la entrada en la barra lateral
sería cosmética — la frontera está en la consulta.

## Lo que se dejó fuera

- **Subir el archivo del papel.** Hoy se guarda el enlace; el módulo de adjuntos
  existe y conectarlo es un paso aparte.
- **Cálculo de prestaciones** (vacaciones acumuladas, treceavo mes, indemnización).
  El historial de contratos y sueldos ya guarda lo que hace falta para calcularlo.
- **Planilla**: generar el pago de la nómina. Hoy el sueldo se registra y se
  consulta, pero el pago no pasa por acá.

## La auditoría

```bash
yarn audit:personal   # con el servidor levantado
```

Ejerce el flujo de permisos de punta a punta contra la API real —pedir,
autorizar, rechazar— y después pasa los invariantes por todo el personal.

Lo que comprueba y por qué esas cosas:

- **Rechazar exige motivo**, y de cuatro caracteres para arriba. Se prueba que
  sin motivo no se deja, que con dos letras tampoco, y que el motivo de quien
  decide **se añade** al del solicitante en vez de pisarlo: la fila tiene que
  conservar las dos mitades de la conversación.
- **Un tipo que no exige autorización nace aprobado.** Una enfermedad no espera
  el visto bueno del dueño para constar.
- **Un permiso ya resuelto no se vuelve a resolver.**
- **«Hoy» es hoy en la tienda.** Se imprime la hora local y la UTC en la
  cabecera de la corrida, para que se vea cuándo divergen: a las nueve de la
  noche en Managua, en UTC ya es mañana.
- **El contador del encabezado cuadra con su lista**, que es el fallo que ya
  se había corregido y no puede volver.
- Y sobre todo el personal: nadie con dos sueldos **base** vigentes, nadie con
  dos permisos autorizados que se pisen, ningún rechazo sin motivo, ninguna
  asistencia que salga antes de entrar.

Deja los permisos de prueba en 2027 y los borra al terminar.

### Tres invariantes que escribí mal

Los tres marcaban como fallo el comportamiento correcto, y los tres se
corrigieron en la auditoría, no en el código:

- **«Nadie tiene dos sueldos vigentes».** Un empleado puede tener a la vez
  sueldo base y viáticos: son filas distintas de `employee_compensation`. Solo
  el `BASE_SALARY` tiene que ser único.
- **«Todo permiso resuelto dice quién lo resolvió».** Los de tipo que se
  aprueba solo no llevan firma porque nadie los firmó.
- **«Hay exactamente un período abierto»** —esa fue en contabilidad, misma
  clase de error: inventarse una regla que el producto nunca tuvo.

## Quién más falta esos días

`LeaveRow.overlappingNames` dice quién tiene un permiso **autorizado** que se
pisa con el que se está mirando. Es el dato que decide un permiso y no estaba:
cuatro días se autorizan sin pensar hasta que resulta que la otra persona del
mostrador también los tiene y la tienda se queda sola.

Va en un `LEFT JOIN LATERAL` dentro de la consulta de la lista y no en una
llamada por fila —serían N+1 sobre una lista que se abre entera—, y solo cuenta
los ya autorizados: los que todavía esperan respuesta no bloquean nada.
