# 🇳🇮 DGI Nicaragua: qué exige y qué le falta a Nicore

> **Estado: investigación, sin implementar.** Levantado el 2026-12-08 a partir de
> la normativa pública (Ley 822 y reformas, Código Tributario, disposiciones de
> la DGI), resúmenes de firmas (PwC, EY, Consortium) y las plantillas oficiales
> de dgi.gob.ni, cruzado con el código del backend y del frontend.
>
> **Nada de esto es asesoría fiscal.** Cada dato lleva su fuente y una
> confianza: **alta** (norma oficial o varias fuentes serias que coinciden),
> **media** (una fuente seria o secundaria coherente) o **baja** (sin
> confirmar). Antes de construir sobre un dato de confianza media o baja, lo
> confirma un Contador Público Autorizado — ver
> [Preguntas abiertas](#preguntas-abiertas-para-un-cpa).

## Para qué sirve este documento

La idea del módulo de libros es que quien use el POS pueda **declarar ante la
DGI con lo que el sistema ya sabe**, sin pasar las ventas a mano a una hoja de
Excel. Para eso hacen falta tres cosas, y este documento las separa:

1. **Qué pide la ley** (secciones A–I).
2. **Qué ya hace Nicore** y **qué le falta** ([Cruce con el código](#cruce-con-el-código)).
3. **En qué orden construirlo** ([Plan propuesto](#plan-propuesto)).

### Limitaciones de la investigación

- Normaweb de la Asamblea rechazó la conexión.
- Los PDF de la Ley 987 y del Decreto 08-2019 son escaneos sin texto.
- El texto de la Ley 822 que se consultó (Justia) es el **original de 2012**.
  Cuando un artículo pudo cambiar con la Ley 891/2014, la 987/2019, la
  1212/2024 o la 1279/2026, se marca.

---

## A. Regímenes

### Régimen general frente a Cuota Fija

La cuota fija es un impuesto conglobado que sustituye al IR y al IVA. Ley 822,
arts. 245-259 ([Justia](https://nicaragua.justia.com/nacionales/leyes/ley-de-concertacion-tributaria-dec-17-2012/gdoc/);
[Consortium Legal, oct-2023](https://consortiumlegal.com/en/2023/10/04/simplified-special-regime-of-fixed-quota-in-nicaragua/)).
Confianza **alta**.

- **Quién entra (arts. 246 y 251):** solo **personas naturales** con ingresos
  mensuales de C$100,000 o menos **e** inventario de C$500,000 o menos, a costo.
- **Exentos de pagar la cuota (art. 248):** ingresos de hasta C$10,000 al mes.
  Igual tienen deberes de información.
- **Excluidos (arts. 249-250):**
  - personas jurídicas, importadores y exportadores;
  - establecimientos permanentes de no residentes, fiduciarios y sociedades de hecho;
  - profesionales liberales;
  - proveedores del Estado con operaciones de más de C$50,000;
  - negocios ubicados en centros comerciales o malls.
- **Tarifa (art. 253, texto original).** Confianza **media**: la tabla de Justia
  está mal formateada y no se confirmó si una reforma la cambió.

  | Estrato | Ingreso mensual (C$) | Cuota mensual (C$) |
  |---|---|---|
  | 1 | 0 – 10,000 | Exento |
  | 2 | 10,000.01 – 20,000 | 200 – 500 |
  | 3 | 20,000.01 – 40,000 | 700 – 1,000 |
  | 4 | 40,000.01 – 60,000 | 1,200 – 2,100 |
  | 5 | 60,000.01 – 80,000 | 2,400 – 3,600 |
  | 6 | 80,000.01 – 100,000 | 4,000 – 5,500 |

- **Pago:** en los primeros 15 días del mes siguiente
  ([DAG 04-2013](https://nicaragua.justia.com/nacionales/disposiciones-administrativas/presentacion-de-declaraciones-y-pagos-de-impuestos-jan-30-2013/gdoc)).
- **Salida obligatoria (art. 256):** si el promedio de 6 meses supera
  C$100,000, avisa en 30 días y pasa al régimen general.
- **Obligaciones (art. 258):**
  - emitir **factura simplificada a solicitud del comprador** (Consortium:
    "facturas autorizadas con pie de imprenta");
  - llevar **registros simplificados de ingresos y egresos**, no la
    contabilidad formal del Código de Comercio;
  - respaldar el inventario con facturas de proveedores inscritos;
  - archivar cronológicamente las facturas de compra.
- **Lo que no hace (art. 259):** no declara IR anual, no paga anticipos, **no
  retiene** y **no traslada IVA**.
- **Para quien le compra:** de un proveedor de cuota fija **no se obtiene
  crédito fiscal** de IVA.
- **Sanciones por deberes formales:** al 50% (CTr art. 127).

### Grandes, principales y demás contribuyentes

Ley 822 art. 61, reformado por la Ley 987
([GCH 2026](https://www.serviciocontablenicaragua.com/guia-para-el-cierre-fiscal-anual-en-nicaragua/);
[Lexology](https://www.lexology.com/library/detail.aspx?g=8f6030d1-3a3b-4fd3-be34-b1cc0520e526); PwC).
Confianza **media-alta**.

| Categoría | Ingresos brutos anuales |
|---|---|
| Grandes contribuyentes | más de C$160 millones |
| Principales contribuyentes | C$60 – 160 millones |
| Demás | menos de C$60 millones |

- La designación formal como gran contribuyente la hace la DGI.
- **A los grandes contribuyentes no se les retiene IR** de actividades
  económicas, salvo en ventas con tarjeta (Reglamento art. 44.1;
  [Nubecore](https://nubecore.com/erp/nicaragua/blog/retenciones-en-la-fuente/)).

## B. IVA

- **Tasas (art. 109):** 15% general; 0% en exportaciones de bienes y de
  servicios a no residentes ([PwC](https://taxsummaries.pwc.com/nicaragua/corporate/other-taxes)).
  Confianza **alta**. No se encontraron tasas reducidas vigentes (una mención
  aislada de 7% para energía residencial, sin confirmar).
- **Exenciones objetivas (art. 127):** **listas taxativas** fijadas por acuerdo
  interministerial con códigos SAC
  ([Acuerdo Ministerial 09-2016](https://nicaragua.justia.com/nacionales/acuerdos-ministeriales/lista-taxativa-de-bienes-o-mercancias-exentas-del-pago-del-iva-comprendidas-en-el-art-127-de-la-ley-de-concertacion-tributaria/gdoc)).
  El texto original incluye, entre otros:
  - libros; **medicamentos**, vacunas y sueros;
  - productos agropecuarios sin procesar;
  - arroz, azúcar, aceite y café con calidades límite;
  - huevos, tortilla, sal, harinas, pan simple y pinolillo;
  - leche, fórmula infantil y queso artesanal;
  - pescado fresco y carnes no procesadas (con exclusiones de cortes);
  - papel higiénico, jabones, detergente, pasta y cepillo dental, desodorante,
    escobas, fósforos y toallas sanitarias;
  - gas butano en envases de 25 lb o menos;
  - ropa y calzado nacional; insumos agropecuarios y veterinarios; bienes usados.

  **La Ley 987 (2019) redujo la lista**
  ([Legal500](https://www.legal500.com/intelligence/nicaragua/tax/new-tax-reform-comes-into-force-in-nicaragua)).
  La lista vigente exacta **no se confirmó**. Coincide con
  [taxes.md](./taxes.md): el sistema no precarga exentos, los marca el dueño.

  **Confirmado por la contadora del usuario (dic-2026):** la mayoría de los
  medicamentos están exentos, pero **no todos**: algunos productos de farmacia
  llevan 15% (ejemplo: el Omega, una vitamina). En la práctica, la factura del
  proveedor marca con **asterisco (`*`) los productos que llevan IVA**; el resto
  viene exento. Consecuencia para el diseño: la exención es **por producto**,
  no por categoría, y en la compra el IVA se decide **línea por línea** según
  lo que diga la factura del proveedor.
- **Servicios exentos (art. 136):** salud humana, educación, transporte
  nacional, servicios financieros, alquiler de vivienda no amueblada, entre
  otros. Confianza **media**.
- **Exenciones subjetivas y exoneraciones (arts. 111-112):** requieren constancia
  o aval de la DGI o el MHCP. Los ingresos exonerados se reportan **aparte** en la
  planilla de ingresos.
- **Crédito fiscal (arts. 116, 118, 119):** confianza **alta**.
  - Solo es acreditable si el IVA va **detallado y por separado en la factura a
    nombre del comprador** (con su RUC y razón social exactos), y el gasto está
    ligado a operaciones gravadas al 15% o al 0%.
  - Se acredita **en el mes de la compra**.
- **Prorrata (art. 121):** si un IVA sirve a operaciones gravadas y exentas a la
  vez, solo se acredita la proporción gravada (gravado ÷ total). La fórmula y la
  periodicidad (mensual o anual) las fija el Reglamento: **sin confirmar**.
- **Retención de IVA:** no se encontró un régimen general vigente (el SAIRI de
  2006 quedó sin efecto en 2013). Los "grandes recaudadores" hacen un **pago
  anticipado quincenal** de IVA ([DGI FAQ](https://www.dgi.gob.ni/FAQ/pago.htm)).
  Confianza **media**.
- **Liquidación mensual** débito − crédito (art. 137). Plazos en la sección E.
- **Ley 1279** (La Gaceta 61, 09-abr-2026): para cerveza, bebidas alcohólicas,
  cigarrillos, refrescos, jugos y energéticas, la base del IVA y del ISC pasa
  del **precio al detallista** al **precio al distribuidor o mayorista**, y se
  deroga el art. 130 numeral 3
  ([VUCEN](https://web.vucen.gob.ni/noticias/ley-n1279-ley-de-reformas-y-derogacion-a-la-ley-n822-ley-de-concertacion-tributaria/);
  [Consortium, abr-2026](https://consortiumlegal.com/2026/04/15/reformas-fiscales-impactan-zonas-francas-isc-y-comercio-exterior-en-nicaragua/);
  [Borrell](https://www.borrellasociados.com/blog/reformas-fiscales-en-nicaragua-2026-cambios-en-iva-isc-zonas-francas-y-aduanas)).
  Las fuentes no coinciden sobre los cigarrillos, y **no se confirmó cómo factura
  el detallista** estos productos. Confianza **media**. Le pega de lleno a la
  pulpería: es la gaseosa del ejemplo de [taxes.md](./taxes.md).

## C. IR

- **IR de actividades económicas (art. 52):** 30% sobre la renta neta
  ([PwC](https://taxsummaries.pwc.com/nicaragua/corporate/taxes-on-corporate-income)).
  Confianza **alta**.
  - Con ingresos brutos anuales de C$12 millones o menos, tarifa progresiva sobre
    la renta neta: 10% hasta C$100k, 15% hasta C$200k, 20% hasta C$350k, 25%
    hasta C$500k y 30% por encima. Confianza **media** (texto original).
- **Pago Mínimo Definitivo (PMD, arts. 58-63, reformados por la Ley 987),**
  sobre la renta bruta gravable, desde las operaciones de marzo de 2019
  ([Asamblea](https://noticias.asamblea.gob.ni/aprueban-decreto-de-interpretacion-sobre-el-pago-minimo-definitivo/);
  [vLex Ley 987](https://ni.vlex.com/vid/ley-no-987-ley-974186542)).
  Confianza **alta**.

  | Contribuyente | Alícuota |
  |---|---|
  | Grandes | 3% (pesca en la Costa Caribe: 2%) |
  | Principales | 2% |
  | Demás | 1% |

  - Se paga con **anticipos mensuales** (art. 63), contra los que se acreditan
    las retenciones IR **que le hicieron** al contribuyente (tarjeta 1.5%, 2% de
    clientes).
  - Al cierre se paga el mayor entre el IR anual y el PMD.
  - Exención del PMD en los primeros 3 períodos de un negocio nuevo, entre otras.
- **Declaración anual IR: formulario 106 en la VET.** Período enero-diciembre;
  vence el **28 de febrero**
  ([EY, avisos 2025](https://www.ey.com/es_ce/technical/tax/tax-alerts/nicaragua-avisos-dgi-sobre-declaracio-anual-ir)).
  Confianza **alta**. El art. 69 original y la DAG 04-2013 decían 3 meses; la
  práctica vigente es 2. Requisitos 2025:
  - el inventario debe coincidir con el reportado en línea;
  - no se admiten revaluaciones;
  - los gastos con crédito fiscal rechazado no son deducibles;
  - solo se deducen las retenciones declaradas y pagadas en el año.
- **Informe de inventario físico al cierre:** quien vende bienes hace el conteo
  al cierre y lo reporta en la VET (Información Exógena → Informe Inventario)
  **a más tardar el 30 de enero**
  ([EY](https://www.ey.com/es_ce/technical/tax/tax-alerts/nicaragua-proximos-vencimientos-obligaciones-tributarias);
  [DGI FAQ](https://www.dgi.gob.ni/FAQ/declaraciones_y_archivos_previ.htm)).
  Confianza **alta**.
- **IR de salarios (art. 23),** renta neta anual después del INSS laboral
  ([PwC](https://taxsummaries.pwc.com/nicaragua/individual/taxes-on-personal-income)).
  Confianza **alta**.

  | Renta neta anual (C$) | Impuesto base (C$) | % sobre el exceso |
  |---|---|---|
  | 0 – 100,000 | 0 | 0% |
  | 100,000 – 200,000 | 0 | 15% |
  | 200,000 – 350,000 | 15,000 | 20% |
  | 350,000 – 500,000 | 45,000 | 25% |
  | Más de 500,000 | 82,500 | 30% |

  - Retención mensual, proyectada a 12 meses; se declara a más tardar el día 5
    del mes siguiente.
  - Retenciones definitivas sobre rentas del trabajo: indemnizaciones 15%, dietas
    25% (concejales 12.5%), no residentes 20%.
- **Rentas de capital:** retención definitiva general del 15% (dividendos,
  intereses, regalías, alquileres); bienes registrables 1% a 7%; paraísos
  fiscales 30%. Confianza **alta**.

## D. Retenciones en la fuente

Reglamento art. 44, reformado por el Decreto 08-2019 (La Gaceta 53,
15-mar-2019). Catálogo de códigos DMI v2.0, vigente desde el 1-mar-2019
([Newmeros](https://newmeros.com/contabilidad/catalogo-de-retenciones-dgi-nicaragua/);
[PwC](https://taxsummaries.pwc.com/nicaragua/corporate/withholding-taxes)).
Confianza **alta** en las tasas, **media** en la numeración de códigos.

| Código | Concepto | Alícuota |
|---|---|---|
| 11 | Salarios | Tabla progresiva |
| 21 | Ventas con tarjeta (retiene el banco) | 1.5% |
| 22 | Compra de bienes y servicios en general, incl. servicios profesionales de personas jurídicas | 2% |
| 23 | Construcción | 2% |
| 24 | Alquileres como giro de negocio | 2% |
| 25 | Bienes agropecuarios (no si la venta pasa por bolsa) | 3% |
| 26 | Madera en rollo | 5% |
| 27 | Servicios profesionales o técnicos de personas naturales | 10% |
| 28-211 | Importadores y otros casos | 10% |
| 41-411 | Definitivas a no residentes y bolsa agropecuaria | Según concepto |
| 511-58 | Rentas de capital | Según concepto |
| 611-612 | Paraísos fiscales | 30% |

- **Mínimo para el 2%:** C$1,000 por factura. Los de 3%, 5% y 10% van sin mínimo.
- **Base:** sin IVA ni ISC.
- **Quién retiene (Ley 822 art. 71):** el Estado, **todas las personas
  jurídicas**, las personas naturales responsables recaudadoras de IVA o ISC, los
  establecimientos permanentes y los designados por la DGI. Los de cuota fija no
  retienen. Confianza **media-alta**.
- **Constancia de retención (Reglamento art. 57),** campos mínimos:
  1. RUC, nombre y domicilio del retenedor.
  2. Nombre y cédula o RUC del retenido.
  3. Concepto.
  4. Valor de la compra sin IVA ni ISC.
  5. Monto retenido.
  6. Alícuota aplicada.
- **Plazo:** declarar y pagar **a más tardar el día 5 calendario** del mes
  siguiente (Decreto 08-2019). La DAG 04-2013 decía "5 días hábiles"; prevalece
  la norma de 2019. Confianza **media-alta**.

## E. Declaraciones en la VET y anexos

- **Declaración Mensual de Impuestos (DMI, versión 2.x):** un solo formulario
  para IVA, anticipo IR o PMD, retenciones e ISC. Su número oficial **no se
  confirmó** (unas fuentes dicen 124, una FAQ de la DGI dice 110).
- **Plazos vigentes en la práctica** ([OMG](https://omgcontabilidad.com/calendario-fiscal);
  [Nubecore](https://nubecore.com/erp/nicaragua/blog/declaracion-mensual-de-impuestos/)).
  Confianza **media-alta**. Si vence en día inhábil, se corre al siguiente (CTr
  art. 7).

  | Día | Obligación |
  |---|---|
  | 5 | Presentar la DMI en la VET y pagar las retenciones |
  | 10 | Retenciones municipales de Managua |
  | 15 | Pagar IVA y anticipo IR/PMD; IMI de la alcaldía |
  | 17 | INSS e INATEC |
  | 30 ene | Informe de inventario físico |
  | 31 ene | Matrícula municipal |
  | 28 feb | Declaración anual IR (formulario 106) |

- **Anexos ("archivos previos"):** se cargan como **Excel** con las plantillas de
  la DGI. La FAQ oficial solo habla de Excel; **no se encontró formato TXT ni
  CSV** ([DGI FAQ](https://www.dgi.gob.ni/FAQ/declaraciones_y_archivos_previ.htm)).
  Requieren archivo previo:
  - las retenciones (un solo archivo: rentas del trabajo, en la fuente y definitivas);
  - el crédito fiscal por compras locales e importaciones;
  - el ISC de derivados del petróleo;
  - el inventario anual.
- **No hay anexo de ventas factura por factura.** Las ventas se reportan
  agregadas por concepto, con rangos y series de facturas por sucursal.
- **Retenciones que le hicieron al contribuyente:** las de tarjeta se digitan en
  la casilla 14 de la DMI.

### Plantillas oficiales descargadas

Están en [`dgi-plantillas/`](./dgi-plantillas/). Los encabezados de abajo son
literales y en ese orden. **Ojo:** son de 2015, modificadas por última vez entre
2017 y 2021; pueden estar superadas por las versiones 2.x.

| Archivo | Origen |
|---|---|
| `credito-fiscal-iva.xlsx` | [dgi.gob.ni/getDoc/5](https://www.dgi.gob.ni/getDoc/5) |
| `credito-fiscal-isc.xlsx` | [dgi.gob.ni/getDoc/7](https://www.dgi.gob.ni/getDoc/7) |
| `retenciones-formato-anterior.xlsx` | [dgi.gob.ni/getDoc/6](https://www.dgi.gob.ni/getDoc/6) |
| `planilla-ingresos.xlsx` | [dgi.gob.ni/getDoc/4](https://www.dgi.gob.ni/getDoc/4) |

**1. Crédito Fiscal IVA** (hoja "CREDITO FISCAL IVA"):

| Col | Encabezado |
|---|---|
| A | Numero RUC |
| B | Nombre y Apellido o Razon Social |
| C | Numero Documento |
| D | Descripcion del Pago |
| E | Fecha de Emision de Documento |
| F | Ingreso sin IVA |
| G | Monto IVA Trasladado |
| H | Codigo Renglon |

**2. Crédito Fiscal ISC:** A No. RUC · B Nombre y Apellido o Razón Social ·
C No. Documento · D Descripción de Pago · E Fecha Doc. · F Ingreso sin Impuesto ·
G Monto ISC Trasladado · H Codigo Impuesto · I No. del Renglón.

**3. Retenciones, formato anterior de 9 columnas.**

> ⚠️ **NO USAR para construir la exportación. Deuda pendiente.** Es de 2017,
> anterior a la DMI v2.0 (2019) y al formato de 11 columnas (aviso 032/03-2021).
> Está pensada para salarios: no tiene número de documento soporte, fecha ni
> código de retención, así que no sirve para la retención del 2% a proveedores.
> **Pendiente:** la contadora entrega la plantilla vigente de la VET; se
> reemplaza este archivo y esta sección con su layout real.

| Col | Encabezado |
|---|---|
| A | No. RUC |
| B | Nombres y Apellidos o Razon Social |
| C | Ingresos Brutos Mensuales |
| D | Valor Cotizacion INSS |
| E | Valor Fondo Pensiones Ahorro |
| F | Base Imponible |
| G | Valor Retenido |
| H | Alicuota de Retencion |
| I | Codigo de Renglon |

Reglas de formato de la FAQ DGI:
- el RUC tiene exactamente 14 caracteres;
- los nombres van sin espacios iniciales, guiones, plecas, puntos, comas ni apóstrofes;
- sin fórmulas;
- la alícuota va vacía en rentas del trabajo;
- el archivo no lleva fila de totales.

**4. Planilla de Ingresos** ("Marzo 2015"): filas fijas Concepto / Valor /
Rango de facturas utilizadas en el mes / Serie. Filas: ingresos gravados por
bienes y por servicios, exentos, exonerados, base ISC, exportaciones, base PMD o
anticipo, ingresos brutos, margen de comercialización y otras.

### Versiones vigentes sin confirmar

- **Retenciones DMI v2.0:** 11 columnas, según el aviso 032/03-2021
  ([TPC](https://tpcgroup-int.com/noticias/uso-de-planilla-de-retenciones-en-la-fuente/)).
  Solo se confirmaron algunas:
  - A: RUC de 14 caracteres, sin guiones;
  - F: número del documento soporte;
  - G: fecha de emisión;
  - J: alícuota sin el signo %;
  - K: código de retención del catálogo.
- **Planilla de ingresos e informe de facturación v2.1** (Aviso 030-01-2024, desde
  la declaración de febrero de 2024): detalle **por sucursal**, con 25 filas de
  rango de facturas inicial y final más la serie
  ([EY](https://www.ey.com/es_ce/technical/tax/tax-alerts/nicaragua-nuevo-formato-para-declaraciones-mensuales)).
- **Faltan** el layout columna por columna de la v2.0/v2.1 y los códigos de
  "Renglón". Dónde conseguirlos:
  - dgi.gob.ni → "Guías e Instructivos" (Guía DMI v2.0, plantillas v2.1, catálogo de códigos);
  - descargando las plantillas desde la propia VET;
  - Centro de Asistencia Tributaria: 2248-9998, centrodeasistenciatributaria@dgi.gob.ni.

**Consecuencia de diseño:** el layout de exportación tiene que ser **versionado y
configurable**. La DGI cambia las plantillas por aviso, y un layout escrito en el
código obliga a desplegar cada vez que cambian.

## F. Facturación

- **Base legal:** CTr art. 103 (emitir facturas "en la forma y contenido que
  exigen las leyes"). Decreto 1357 de 1983, Ley de Pie de Imprenta Fiscal: al pie
  van el RUC de la imprenta, la orden de trabajo, la fecha, la cantidad de
  libretas y la numeración correlativa
  ([Justia CTr](https://nicaragua.justia.com/nacionales/leyes/codigo-tributario-de-la-republica-de-nicaragua-nov-23-2005/gdoc/)).
  Confianza **alta**.

### Facturación computarizada: Disposición Técnica 09-2007

La Gaceta 134, 16-jul-2007
([Justia](https://nicaragua.justia.com/nacionales/disposiciones-tecnicas/requisitos-para-uso-de-sistemas-de-facturacion-computarizadas-jul-16-2007/gdoc)).
Confianza **alta** en el texto, **media** en su vigencia (no se halló norma que la
sustituya). Es la norma que más le pega a Nicore.

- **Autorización previa** de la Administración de Rentas. La solicitud incluye:
  - la fecha de inicio;
  - nombre, lenguaje y módulos del sistema, y si se tiene el código fuente;
  - datos del proveedor del software (RUC) y la factura o contrato de compra o soporte;
  - una muestra de la factura;
  - manuales técnico y de usuario en español.
- **Requisitos del sistema:**
  - usuarios y claves;
  - **respaldo diario**;
  - numeración **continua e inalterable**;
  - distinguir contado y crédito;
  - encabezado con razón social, dirección, teléfono y nombre comercial;
  - **base gravable e IVA por separado**.
- **Número de autorización de la DGI** en la esquina inferior derecha de cada
  factura.
- **Anulación:** se conservan el original y todas las copias con sello
  "ANULADO". Si la devolución es en un día posterior, **no se anula: se emite nota
  de crédito** y se revierte el inventario con un comprobante numerado.
- **Sucursales:** numeración consecutiva desde 1, distinguida por **serie**.
- **Recibos usados como factura:** cumplen todos los requisitos y cuentan siempre
  como contado.
- **Proforma:** leyenda "Factura Pro forma", sin valor fiscal.
- **Contingencia:** talonario preimpreso con numeración distinta, informada a la
  DGI. Al volver el sistema se capturan las manuales y se imprime la computarizada
  referenciando la manual.
- **Cambios del sistema:** se avisan antes a la DGI.
- **Notas de crédito y débito:** punto 3.4; deben referenciar la factura
  original. No se encontró un formato propio. Confianza **media**.

### Contabilidad computarizada: Disposición Técnica 03-2007

La Gaceta 104, 04-jun-2007
([Justia](https://nicaragua.justia.com/nacionales/disposiciones-tecnicas/formalidades-para-uso-de-sistemas-contables-computarizados-jun-4-2007/gdoc)).

- Autorización previa.
- Comprobantes de diario y cheques con **numeración consecutiva e independiente
  por tipo**.
- Los documentos anulados **nunca se destruyen**.
- Emite Balance General, Estado de Resultados (consolidado con sucursales) y
  **Balanza de Comprobación** con saldo anterior, débitos, créditos y saldo final.
- En **córdobas y en español**.
- Libros registrados en el Registro Público Mercantil y sellados por la DGI.

### Factura electrónica

**No se encontró ninguna norma oficial** (disposición, Gaceta, calendario ni
esquema XML) que establezca factura electrónica obligatoria ni un piloto a 2026.
Las fuentes comerciales se contradicen ("voluntaria con autorización" frente a
"obligatoria por etapas") y ninguna cita norma. Conclusión, confianza **media**:
rige la facturación computarizada autorizada de la DT 09-2007, **sin transmisión
en línea**. Se confirma con la DGI antes de diseñar una integración.

Tampoco se halló norma vigente específica para máquinas registradoras o fiscales.

## G. Libros contables

- **Código de Comercio (1914), art. 28:** Inventarios y Balances, Diario, Mayor
  (y Copiador), **encuadernados, foliados y presentados en el Registro Público
  Mercantil**. Las sociedades llevan además Actas y Acciones
  ([Justia](https://nicaragua.justia.com/nacionales/codigos/codigo-de-comercio-de-nicaragua-apr-30-1914/gdoc)).
  Confianza **media**.
- **Código Tributario:**
  - art. 102: llevar registros que respalden las declaraciones;
  - art. 103: inscribir libros; contabilidad al día, **con no más de 3 meses de
    atraso**; conservar documentos durante la prescripción;
  - art. 81: registros electrónicos **con autorización previa** (DT 03-2007).
- **Conservación:** prescripción de **4 años**, o **6** si hubo declaración
  inexacta u ocultación (CTr art. 43). Se conserva **6 años como mínimo**.
  Confianza **alta**.
- **Moneda e idioma:** córdobas y español. Confianza **alta**.
- **NIIF para PYMES:** adoptada por el Colegio de Contadores Públicos de Nicaragua
  (resolución de 2010,
  [IASPlus](https://www.iasplus.com/en/binary/americas/1005niresolutionsme.pdf/at_download/file)).
  Vigencia del 1-jul-2011 sin confirmar.

## H. Otros

### Municipal (no DGI)

([PwC](https://taxsummaries.pwc.com/nicaragua/corporate/other-taxes)). Confianza **alta**.

- **IMI:** 1% mensual sobre las ventas en cada municipio.
- **Matrícula:** 2% anual sobre el promedio de ingresos de octubre a diciembre (1%
  del capital si el negocio es nuevo); vence el 31 de enero.
- **IBI:** 1% sobre el 80% del valor catastral.
- **Managua:** el alcalde designa retenedores del IMI (Plan de Arbitrios, art. 8),
  que declaran del día 1 al 10
  ([EY](https://www.ey.com/es_ce/technical/tax/tax-alerts/nicaragua-alcaldia-de-managua-anuncia-nuevo-plazo-para-la-declaracion)).

No es de la DGI, pero el POS es quien tiene la venta por municipio.

### ISC

Monofásico: lo cobra el fabricante o importador. Alcohol y cerveza C$64 por litro
de alcohol absoluto; cigarrillos C$3,842 por millar; bebidas azucaradas aumentadas
por la Ley 987, con base al distribuidor desde la Ley 1279. **El detallista no
cobra ISC.** Confianza **media**.

### Nómina

([PwC](https://taxsummaries.pwc.com/nicaragua/corporate/other-taxes); reforma INSS
2019 sin techo salarial). Confianza **alta**.

| Concepto | Tasa | Notas |
|---|---|---|
| INSS laboral | 7% | Sobre el salario total |
| INSS patronal | 21.5% / 22.5% | 22.5% con más de 50 empleados |
| INATEC | 2% | Patronal |
| Pago INSS e INATEC | Día 17 aprox. | Según la factura del INSS |

El "aporte" partidario de 2-10% reportado en mayo de 2026 **no es una
obligación legal** y no se modela.

### Tipo de cambio BCN

Fijo en **C$36.6243 por US$**, con **deslizamiento 0% para 2026**
([BCN oct-2025](https://www.bcn.gob.ni/sites/default/files/noticias/notas_prensa/2025/np_tcdeslizamineto201025.pdf)).
Confianza **alta**. Con tasa fija el diferencial cambiario con el dólar es casi
cero en 2026, pero el sistema tiene que seguir soportando la tabla diaria: antes de
2024 hubo deslizamiento y puede volver. El tratamiento fiscal del diferencial
(devengado o realizado) no se confirmó.

### Formato del RUC

14 caracteres desde julio de 2013
([DAG 01-2013](https://nicaragua.justia.com/nacionales/disposiciones-administrativas/inscripcion-en-la-ventanilla-electronica-tributaria-vet-y-actualizacion-de-numero-ruc-jan-30-2013/gdoc)).
Confianza **alta** en la longitud, **media** en el patrón.

- **Persona jurídica:** letra más 13 dígitos (ej. `J0310000000000`).
- **Persona natural:** la cédula sin guiones — 3 dígitos de municipio, 6 de fecha
  DDMMAA, 4 de consecutivo y 1 letra (ej. `0010101010001A`).
- **No hay dígito verificador público confirmado.** Se valida solo longitud y
  patrón.

## I. Sanciones que afectan el diseño

Código Tributario.

- **Unidad de multa (art. 8):** el texto original dice US$1; otra fuente dice C$25
  por reforma. **Sin confirmar.**
- **Deberes formales (arts. 126-127):**
  - libros o registros: 30-50 unidades **por cada mes** de atraso;
  - actos no autorizados (ej. facturar sin autorización): 50-70 unidades más la anulación;
  - no conservar documentos: 90-110 unidades;
  - contabilidad desactualizada: 110-130 unidades;
  - no hacer el inventario físico: 130-150 unidades;
  - cuota fija: al 50%.
- **Contravenciones (arts. 137-138):** **no emitir factura**, doble facturación o
  doble juego de libros, no llevar ni exhibir libros. 500-1,500 unidades, más hasta
  el 100% del impuesto evadido, más **cierre del negocio hasta 6 días hábiles**.

---

## Cruce con el código

Revisado el 2026-12-08 sobre `backend/src` y `frontend/apps`.

### Lo que ya cumple

| Requisito | Dónde |
|---|---|
| Partida doble, diario, mayor, balanza con dos parejas de columnas, resultados, balance general | `src/accounting/services/accounting-views.service.ts` — ver [accounting.md](./accounting.md) |
| Nada se borra: anular y revertir en lugar de borrar | `JournalEntryStatus`, `reverseJournalEntry` |
| Córdobas y español | `stores.currency_code` = NIO al crear la tienda; nombres de período en español |
| Cierre mensual como asiento | `accounting-setup.service.ts` `closePeriod` |
| Período `LOCKED` = ya declarado | `AccountingPeriodStatus` |
| IVA 15% por línea, inclusivo o no, exento y gravado en el mismo ticket, tasa congelada en la venta | `checkout.service.ts` `splitTaxes`; `sale_item_taxes` — ver [taxes.md](./taxes.md) |
| Numeración de ventas sin huecos por sucursal | `document_sequences` + `DocumentSequencesService.next()` |
| Anulación conserva el número, solo dentro del turno; después, nota de crédito | `cancelSale` (`checkout.service.ts:370`); `sale-returns.service.ts` (`NC-`) |
| RUC y razón social de la tienda, del cliente y del proveedor | `stores.tax_id/legal_name`, `customers.tax_id`, `suppliers.tax_id` |
| Número de factura del proveedor | `purchases.supplier_invoice_number`, `expenses.vendor_reference` |
| Tabla de tipos de cambio con fuente OFFICIAL | `src/exchange-rates/` |

### Bug que afecta lo declarado (resuelto)

**Resuelto:** `cancelSale` ahora escribe el asiento contrario `SALE_CANCEL` en la misma transacción (ver [accounting.md](./accounting.md#revertir-no-borrar)). Lo que sigue describe el problema original.

**Una venta contabilizada que después se anula se queda en el libro.**
`cancelSale` (`src/sales/services/checkout.service.ts:370`) no toca el asiento, y
el barrido solo excluye las `CANCELLED` que **aún no** tenían asiento
(`posting.service.ts:279`). Consecuencia: ventas e IVA por pagar inflados, que es
lo que se declara en la DMI. La reparación natural es la de
[accounting.md](./accounting.md#revertir-no-borrar): revertir el asiento al anular.

### Lo que falta

Prioridad: **O** = obligatorio para declarar; **R** = recomendado.

| # | Gap | Hoy | Norma | Prio |
|---|---|---|---|---|
| 1 | ~~**Perfil fiscal**~~ **resuelto** | Columnas fiscales en `stores` (régimen, persona, categoría, retenedor, municipio, inicio de operaciones) + `StoreFiscalProfileService`; la tarifa IR no se guarda (depende de ingresos anuales, ver `taxes.md`). Antes: solo `store_settings.tax_enabled` | Régimen (general / cuota fija), tamaño (grande / principal / resto → PMD 3/2/1%), agente retenedor, persona natural o jurídica, municipio, inicio de operaciones (exención PMD), tarifa IR (30% o tabla) | O |
| 2 | **Exportar** | Nada: sin librería de Excel, PDF ni CSV en backend ni frontend | Anexos en Excel (sección E); libros impresos y foliados (sección G) | O |
| 3 | ~~**Factura conforme a DT 09-2007**~~ **resuelto en lo esencial** | Factura a pedido por venta (`issueInvoice`): `INVOICE` con serie por sucursal (`store_branches.invoice_series`, número `A-000001`, consecutivo atómico), autorización DGI por sucursal (número y fecha, opcionales, copiadas a la venta), contado o crédito, base gravada / exenta / IVA por tasa (`saleDocument`). **Pendiente:** proforma, modo contingencia, nota de crédito imprimible con formato fiscal, ESC/POS, exento vs exonerado (gap 7) | Número de autorización DGI, serie por sucursal, contado o crédito, base / exento / IVA separados, proforma, modo contingencia | O |
| 4 | ~~**RUC del cliente en la venta**~~ **resuelto** | `createSale` acepta `customerTaxId` y `customerName` (RUC validado con `utils/ruc.ts`); si no se teclean, se copian de la ficha del cliente registrado. Se escriben `sales.customer_tax_id` y `customer_name`. El RUC tecleado no se guarda en la ficha | Crédito fiscal del comprador (art. 116) | O |
| 5 | ~~**Ticket sin contenido fiscal**~~ **resuelto (backend)** | `saleDocument` devuelve encabezado de tienda, RUC, serie y número, cliente, gravado / exento / IVA, contado o crédito y autorización; la impresión es del frontend (`window.print()`) | DT 09-2007 | O |
| 6 | ~~**IVA de compras y gastos**~~ **resuelto (backend)** | El IVA sale de los impuestos del catálogo por línea (`taxUuids`) y se guarda en `purchase_item_taxes` / `expense_item_taxes` con snapshot; `vat_credit_status` por documento (tienda sin IVA o cuota fija, proveedor cuota fija, RUC válido, número de documento); no acreditable va a costo; devoluciones de compra con IVA y asiento `PURCHASE_RETURN`; `vatCreditAnnex` devuelve las filas A-H del mes. **Pendiente:** prorrata (art. 121: fórmula sin confirmar y exige marcar compras «comunes»), códigos de renglón (columna H), export Excel (paso 7) | Anexo de crédito fiscal (RUC, documento, fecha, monto sin IVA, IVA); proveedor de cuota fija no da crédito; prorrata | O |
| 7 | ~~**Clasificación del impuesto**~~ **resuelto** | `taxes.classification` (`GRAVADO`/`EXENTO`/`EXONERADO`/`EXPORTACION`), congelada por línea; `saleDocument` separa gravado, exento, exonerado y 0 %. Una variante sin impuesto sigue siendo exenta | Gravado 15% / exento art. 127 / exonerado con constancia / 0% exportación | O |
| 8 | **Retenciones** — **parcial (6a, backend)** | Retenciones que hace la tienda: catálogo 21-27 (`DMI-2019-03`) en `stores/fiscal/ir-withholding.catalog.ts`, regla (mínimo C$1,000 para 22/23/24, base sin IVA, régimen y exención del proveedor) en `ir-withholding.rules.ts`; se aplican al registrar o pagar compras y gastos, una por documento (`ir_withholdings`, número `RET-`), bajan lo pendiente, se anulan a mano o con la factura, se recalculan en devoluciones; asientos `IR_WITHHOLDING` / `IR_WITHHOLDING_VOID` (Dr cuentas por pagar / Cr `2104`); constancia (`irWithholdingCertificate`) y reporte mensual (`irWithholdingsMadeReport`, vence el día 5). **Pendiente (6b):** retenciones sufridas (tarjeta 1.5 %, 2 % de clientes), su acreditación en el PMD y la plantilla v2.0 | Catálogo de códigos y alícuotas, mínimo C$1,000, constancia (6 campos), retenciones sufridas (tarjeta 1.5%, 2% de clientes) | O |
| 9 | **Liquidación mensual** | Un solo número `taxDue` en el resumen | Débito − crédito con saldo a favor arrastrado; anticipo PMD menos retenciones sufridas | O |
| 10 | **Planilla de ingresos v2.1** | Reportes sin dimensión de sucursal | Rangos de facturas y serie por sucursal; gravado bienes / servicios, exento, exonerado, base PMD | O |
| 11 | **Inventario al cierre** | No hay informe | Conteo valorado al cierre, VET antes del 30 de enero, cuadrando con contabilidad | O |
| 12 | **Numeración de asientos** | `entry_number` = diario + id global por tienda | DT 03-2007: consecutiva e independiente por tipo | O |
| 13 | **Tipo de cambio en documentos** | `exchange_rate` siempre 1; asientos sin moneda | Equivalente en C$ con la tasa BCN del día, guardada por documento | O |
| 14 | ~~**Validación de RUC**~~ **resuelto** | `src/utils/ruc.ts`: normaliza y valida 14 caracteres en tienda, clientes y proveedores, solo cuando el valor cambia. Antes: `/^[0-9A-Za-z-]*$/` | 14 caracteres, patrón por tipo | O |
| 15 | **Plan de cuentas** | Ya tiene `2104` con enlace `IR_WITHHOLDING_PAYABLE` y `1106` con `IR_ADVANCE` (sin uso hasta 6b). Sin cuentas ni mapeos de anticipo/PMD, IMI, INSS, INATEC, gasto IR | Para asentar los puntos 8, 9 y 16 | O |
| 16 | **Planilla de sueldos** | Sin corrida de nómina; diario `NOM` y cuentas `2106`/`5202` sin uso | INSS 7% / 21.5-22.5%, INATEC 2%, IR salarial; anexo de rentas del trabajo | R |
| 17 | **Cuota fija** | — | Registro simplificado de ingresos y egresos; alerta al pasar C$100k de promedio o C$500k de inventario | R |
| 18 | **Calendario fiscal** | — | Días 5, 10, 15 y 17; 30 y 31 de enero; 28 de febrero; corrimiento por día inhábil | R |
| 19 | **Activos fijos** | Solo cuentas `1201`/`1202` manuales | Registro y depreciación | R |
| 20 | **IMI municipal** | — | 1% por municipio; base de la matrícula | R |
| 21 | **Expediente de autorización DGI** | — | Ficha técnica, muestra de factura y manuales en español que pide la DT 09-2007 | R |

**No hace falta:** ISC (el detallista no lo cobra) ni factura electrónica XML (no
hay norma vigente). Conviene sí que el documento de venta quede canónico e
inalterable, por si llega.

## Plan propuesto

En orden de dependencia, no de tamaño:

1. ~~**Bug de la anulación**~~ — **resuelto**: anular una venta contabilizada revierte su asiento.
2. ~~**Perfil fiscal de la tienda** (gap 1) y **validación de RUC** (14)~~ —
   **resuelto**. Todo lo demás pregunta por el régimen.
3. ~~**Clasificación del impuesto** (7)~~ — **resuelto**. Queda el **plan de cuentas** (15).
4. ~~**Factura con serie, autorización y RUC del cliente** (3, 4, 5)~~ —
   **resuelto** (ver `sales-history.md` y `taxes.md`). Quedan proforma,
   contingencia, imprimir la nota de crédito y ESC/POS.
5. ~~**IVA de compras y gastos por catálogo** (6), con régimen del proveedor~~ — **resuelto (backend)**; la prorrata queda como deuda.
6. **Liquidación mensual IVA y PMD** (9) — **parcial (backend)**: `monthlyTaxReturn` calcula débito, crédito, saldo y PMD; no arrastra el saldo a favor anterior ni acredita retenciones que le hicieron. **Pendiente:** la **planilla de ingresos por sucursal** (10).
7. **Exportación Excel de anexos** con layout versionado (2) — **parcial (backend)**: `vatCreditAnnexFile` genera el anexo de crédito fiscal (layout `DGI-2015`). Pendiente: planilla de ingresos y retenciones (plantilla v2.0).
8. **Retenciones** (8) — **parcial**: las que hace la tienda están hechas (6a); quedan las recibidas y su efecto en el PMD (6b).
9. **Libros en PDF foliados**, numeración por tipo (12) e **inventario al cierre** (11).
10. **Tipo de cambio en documentos** (13).
11. Planilla, cuota fija, calendario, activos, IMI (16-20).

## Preguntas abiertas para un CPA

1. ¿Sigue vigente la DT 09-2007, o hay norma de 2024-2026 sobre factura
   electrónica u otro régimen? ¿Puede un SaaS multi-tenant obtener una
   autorización como proveedor, o cada contribuyente tramita la suya?
2. Layout exacto vigente (v2.0 o v2.1) de retenciones (11 columnas), crédito
   fiscal IVA y planilla de ingresos e informe de facturación; valores válidos de
   "Código Renglón"; número oficial del formulario DMI (124 o 110).
3. Ley 1279 (2026): ¿el detallista del régimen general cobra 15% sobre su precio
   en cerveza, refrescos y cigarrillos, o se aplica una base especial? ¿Cómo queda
   el crédito fiscal?
4. Lista taxativa vigente del art. 127 tras la Ley 987, con códigos SAC:
   medicamentos (farmacias), canasta básica y ropa.
5. Fórmula y periodicidad de la prorrata del IVA (mensual o anual).
6. ¿Se retiene el 2% IR a un proveedor de cuota fija? ¿Y a personas naturales del
   régimen general que no son responsables recaudadoras?
7. Plazo de la DMI: ¿presentación el 5 y pago el 15 para todos? ¿Plazos especiales
   para grandes contribuyentes?
8. ¿Siguen vigentes la tabla progresiva del art. 52 (C$12M) y la tarifa de cuota
   fija del art. 253? ¿Cuánto vale hoy la unidad de multa (US$1 o C$25)?
9. Libros electrónicos: procedimiento actual de autorización ante la DGI y el
   Registro Mercantil, y si se aceptan libros 100% digitales.
10. Deducibilidad de pagos grandes en efectivo (posible límite de C$50,000
    bancarizado) y tratamiento del diferencial cambiario.
11. Notas de crédito y débito: ¿numeración propia o compartida, referencia
    obligatoria, plazo? ¿El tiquete del POS vale como factura de contado a
    consumidor final?
12. Anexo de crédito fiscal (valores por defecto aplicados, a confirmar): columna H «Código Renglón» va vacía; columna F «Ingreso sin IVA» es la base gravada de las líneas con IVA (¿o el total sin IVA del documento?); columna E se escribe como fecha de Excel `dd/mm/yyyy` (¿o texto?).
13. PMD: la exención se aplica por 3 años calendario contando el de inicio (¿o 3 períodos fiscales completos?), y la base incluye ventas netas exentas, exoneradas y de exportación (¿corresponde?).
