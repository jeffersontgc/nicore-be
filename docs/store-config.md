# ⚙️ Configuración de la tienda

Lo que el dueño puede cambiar de su propio negocio, y lo que no.

Antes no podía cambiar **nada**: el nombre, el RUC, si se fía, con qué límite o
si se comisiona quedaban como los dejó el alta que hace Nicore, y corregir un
teléfono mal escrito pasaba por pedir que lo tocaran en la base. Un negocio que
se muda de local o que decide dejar de fiar no puede depender de eso.

## Cinco grupos, y el corte no es estético

| Grupo | Quién lo cambia | Por qué |
|---|---|---|
| Datos del negocio: nombre, razón social, RUC, correo, teléfono, dirección | El dueño | Los tiene mal escritos quien los escribió; nada de lo ya registrado depende de ellos |
| Operación: fiado, límite, comisiones, existencia negativa | El dueño | Es la decisión de cómo se vende, y cambia de aquí en adelante |
| La plantilla del punto de venta | El dueño | Es presentación pura: no cambia qué se puede hacer ni cómo se calcula nada |
| Perfil fiscal: régimen, tipo de persona, categoría, agente retenedor, municipio, inicio de operaciones | El dueño | Es información que el dueño conoce y hoy no la lee ningún cálculo; no reinterpreta el pasado |
| Zona horaria, moneda, cobra impuesto | **Nicore** | **Reinterpretan el pasado**, no solo el futuro |

El último grupo es el que importa entender. La zona horaria es con la que se
agrupan los días en todos los informes: moverla en una tienda con 265 ventas
reagrupa días ya cerrados y puede mover ventas de un mes a otro. Apagar el
impuesto cambia cómo se leen totales ya cobrados. No es que el dueño no tenga
derecho, es que el cambio necesita a alguien que avise antes; y quien avisa es
Nicore. La pantalla los enseña —con candado y con la cuenta de ventas que hay
detrás— porque un «esto no se puede cambiar» sin decir cuánta historia hay se
lee como un capricho.

`UpdateStoreSettingsInput` **no declara esos tres campos** —zona horaria, moneda e impuesto— aunque vivan en la
misma tabla. Dejarlos fuera del input es el candado: un `if` en el servicio se
puede quitar de un descuido, un campo que no existe en el esquema no se manda.

## La API

Detrás de `GqlAuthGuard` + `TenantGuard` + **`StoreOwnerGuard`**: la
configuración de la tienda no es cosa de un vendedor.

| Operación | Qué hace |
|---|---|
| `storeConfig(storeUuid)` | Todo en un objeto plano: los datos, los ajustes, los valores por defecto con nombre y cuánta historia hay detrás |
| `updateStoreProfile` | Nombre, razón social, RUC y contacto |
| `updateStoreSettings` | Fiado, límite, comisiones y existencia negativa |
| `storeFiscalProfile(storeUuid)` | El perfil fiscal: régimen, tipo de persona, categoría, retenedor, municipio, inicio de operaciones; RUC y razón social en solo lectura, `taxEnabled`, tasa de PMD de hoy (zona de la tienda), `isPmdExempt` e `isComplete` |
| `updateStoreFiscalProfile` | Mantiene el perfil fiscal. Lo que no viene no cambia; un perfil declarado no vuelve a «sin declarar». Valida la coherencia (R1-R4, ver `taxes.md`) sobre el estado final |

**Facturación por sucursal.** `updateBranch` (solo dueño) también guarda
`invoiceSeries`, `dgiAuthorizationNumber` y `dgiAuthorizationDate`. La serie (1 a 5
letras o números; `V`, `NC` y `PAUSA` reservadas) es única en la tienda y no se
puede cambiar ni quitar después de emitir la primera factura; la autorización es
opcional y siempre editable (la fecha no puede ser futura ni ir sin número).
Detalle en [sales-history.md](./sales-history.md).

El RUC y la razón social siguen editándose con `updateStoreProfile`. El RUC se
normaliza (mayúsculas, sin guiones ni espacios) y se valida a 14 caracteres
**solo cuando cambia**: un RUC viejo inválido no bloquea editar el teléfono.

### Desde el console

`setPlatformStoreTaxEnabled(storeUuid, taxEnabled)` (detrás de
`PlatformAdminGuard`) enciende o apaga el cobro de IVA. Antes de esto el único
punto que escribía `tax_enabled` era el alta de la tienda; ahora Nicore puede
corregirlo después. Encenderlo fija `fiscal_regime = GENERAL`; apagarlo no toca
el régimen. Queda auditado. `PlatformStoreRow` ahora trae `taxEnabled` y
`fiscalRegime`.

Backend: `StoreFiscalProfileService.findByStoreId(storeId)`, exportado por
`StoresModule`, es la puerta para que los módulos fiscales (factura,
liquidación, retenciones) pregunten el régimen.

Son **dos mutaciones y no una** porque son dos decisiones distintas: los datos
los corrige quien los tiene mal; la operación la cambia quien decide cómo se
vende. Juntarlas obligaría a mandar las dos cosas para tocar una.

Los campos opcionales distinguen **«no vino» de «vino vacío»**: lo primero deja
el valor, lo segundo lo borra. Tratarlos igual haría que abrir la pantalla y
guardar borrase la razón social de quien nunca tocó ese campo.

Las dos contestan cuántos cambios hubo —«Datos guardados: 2 cambios»— o «Sin
cambios». Un «listo» a secas deja al dueño sin saber si guardó.

## El interruptor de comisiones ahora manda

`commission_enabled` estaba en la tabla desde el diagrama original y **no lo
leía nadie**: se devengaba igual con la tienda configurada para no comisionar.
Un ajuste que no hace nada es peor que no tenerlo, porque quien lo apaga se
queda creyendo que apagó algo.

Ahora `CommissionEngineService.accrue` lo comprueba antes de mirar un solo
empleado y contesta «Esta tienda no comisiona. Activá las comisiones en
Configuración y volvé a intentar.» El seeder de demostración lo enciende
llamando a `updateStoreSettings`, porque el alta de plataforma no lo acepta
todavía: sin eso, una tienda demo con comisiones y el interruptor apagado no
podría devengar nada.

`cash_session_per_user` sigue igual —se guarda y nadie lo lee— y **por eso no
está en la pantalla**. Hacerlo real no es un portero de una línea: cambia si el
turno de caja es de la persona o de la caja, y eso toca `requireOpenSession` y
todo el arqueo. Queda pendiente, y hasta entonces no se ofrece.

## Quién entra a la tienda

`storeUsersView(storeUuid, …)` lista a la gente con acceso, y unir **dos
caminos** no es un detalle:

- **El dueño**, al que la tienda apunta por `stores.user_tenant_id`. No tiene
  fila en `users_tenants_stores`: la tienda es suya, no una asignación.
- **El personal**, que sí cuelga de `users_tenants_stores`.

Buscar solo por la segunda deja al dueño fuera de su propia lista de usuarios,
que es justo la pantalla donde espera verse.

Cada fila lleva **dos uuid** y no es redundancia: el de la cuenta —la persona— y
el de la membresía, que es lo que se da y se quita. La cuenta sigue existiendo
cuando se le retira el acceso a esta tienda, y podría tener acceso a otra.

`setStoreUserAccess` mueve `users_tenants.status`, que es el portero de verdad.
Tres cosas que hace y conviene saber:

- **Al dueño no se le puede quitar.** Quedaría la tienda sin nadie que pueda
  volver a darlo, y no hay forma de deshacerlo desde la propia aplicación. Es un
  candado del servidor, y la pantalla tampoco lo ofrece.
- **Comprueba que la membresía sea de esta tienda.** Sin eso, un uuid de
  membresía de otro negocio dejaría al dueño de una tienda apagarle el acceso a
  alguien de otra.
- **Queda en la auditoría**, con el estado anterior y el nuevo.

El mensaje dice qué se conserva: «Ana Rugama no puede entrar. Su expediente y
sus ventas siguen ahí.» Quitar el acceso no es borrar a nadie, y el dueño tiene
que poder estar seguro de eso antes de tocar el botón.

## La fuga que había aquí

Las consultas `users` y `user` iban detrás de **solo `GqlAuthGuard`**, sin
ningún filtro por tenant. Cualquier sesión válida listaba las cuentas de todos
los negocios de la plataforma. Se comprobó con el token de una vendedora de la
tienda demo antes de tocar nada: devolvió los 9 usuarios de las 5 tiendas, con
el correo del superadministrador incluido.

Las dos se quitaron, y con ellas el `findAll` sin acotar del servicio, para que
nadie las vuelva a exponer. Lo que las sustituye es `storeUsersView`, acotado y
solo para el dueño. El listado global sigue existiendo donde corresponde:
`platformUsers`, detrás de `PlatformAdminGuard`, en el console.

Es la clase de fallo que [multi-tenant.md](./multi-tenant.md) describe: no
aparece en ninguna pantalla, no rompe nada, y está abierto hasta que alguien
mira los guards uno a uno.

## El alta de vendedor

`createSeller` crea **dos cosas en una transacción**: la cuenta con la que entra
y su ficha de empleado, unidas por `employee_users`. Van juntas porque quien
cobra en el mostrador necesita las dos —la cuenta para entrar y la ficha para
que su venta tenga a quién atribuirse— y separarlas dejaba vendedores sin
expediente, que es lo que rompe las comisiones.

La contraseña la pone el dueño y la entrega a mano. No hay invitación por correo
a propósito: en una ferretería de barrio el vendedor no tiene correo propio, y
atar el alta a uno la hacía imposible.

## La plantilla del punto de venta

`store_settings.selected_template` guarda cuál de las seis disposiciones usa el
mostrador: `default_template` o `template_1` … `template_5`.

Es **presentación pura** —no cambia qué se puede hacer ni cómo se calcula nada—
y por eso vive junto a las demás preferencias y no en una tabla propia. La
columna es `varchar` y no un enum de Postgres a propósito: añadir una plantilla
es entonces un despliegue del frontend y no una migración con `ALTER TYPE`. La
validación de que el valor es uno de los conocidos la hace la API con
`@IsEnum(PosTemplate)`, y el frontend cae a la de siempre ante un valor que no
reconoce, para que el mostrador nunca abra en blanco.

Los miembros del enum van en minúscula —contra la costumbre del resto de
`enums.ts`— porque **GraphQL expone la clave, no el valor**: con
`TEMPLATE_3 = 'template_3'` la API hablaría `TEMPLATE_3` y la base `template_3`,
dos vocabularios para lo mismo.

La lee `posSettings(storeUuid)`, una consulta de dos campos **sin
`StoreOwnerGuard`**: quien la necesita es el mostrador, y ahí quien está parado
es un vendedor. Pedirle la configuración entera —que además no puede leer— sería
cargar veinte campos para usar dos.

El segundo campo es `allowsNegativeStock`, y está ahí por un fallo: el mostrador
dejaba subir la cantidad por encima de la existencia. El servidor lo rechazaba
al cobrar —con un mensaje bueno, «Solo quedan 1 de X»— pero el cajero se
enteraba con el cliente enfrente y el carrito armado. Para poner el tope en el
mostrador hace falta saber si la tienda **quiere** vender sin existencia:
limitar siempre dejaría sin vender a las que activaron el ajuste a propósito.
Va en la misma consulta que la plantilla porque el mostrador ya la pide al
abrir, así que no cuesta un viaje más.

`posTemplate` sigue existiendo para la pantalla de configuración, que solo
necesita la plantilla, e internamente llama a `posSettings`.

Ver [post-webapp/docs/pos-templates.md](../../post-webapp/docs/pos-templates.md).
