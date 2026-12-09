# 📚 Documentación

| Documento | Contenido |
|---|---|
| [architecture.md](./architecture.md) | Stack, organización del código, flujo de una petición y decisiones de diseño |
| [standards.md](./standards.md) | **Especificación normativa** para construir módulos: plantillas de entidad, DTO, servicio, resolver y módulo |
| [database.md](./database.md) | Esquema, migraciones, convenciones de mapeo y modelo multi-tenant |
| [entity-map.md](./entity-map.md) | Mapa canónico tabla → módulo → clase → archivo (141 entidades) |
| [auth.md](./auth.md) | Autenticación JWT, sesiones, rotación de tokens, guards y decoradores |
| [multi-tenant.md](./multi-tenant.md) | Aislamiento por tienda: cómo se autoriza y se acota cada consulta |
| [plans-and-billing.md](./plans-and-billing.md) | Planes, visibilidad de módulos por tipo de negocio, suspensión y cobranza presencial |
| [cash-register.md](./cash-register.md) | Caja: qué entra y qué no, arqueo por turno y corte del día |
| [dashboards.md](./dashboards.md) | Paneles del console y la tienda: módulo sin entidades, zona horaria y agregaciones |
| [sales-history.md](./sales-history.md) | Historial de ventas del dueño: mes → día → persona, y las reglas que dan números mal si se ignoran |
| [taxes.md](./taxes.md) | IVA: interruptor por tienda, precio inclusivo y la mezcla de exentos y gravados |
| [barcodes.md](./barcodes.md) | Códigos de barras: varios por variante, el escaneo y qué se dejó fuera |
| [store-catalogs.md](./store-catalogs.md) | Impuestos, listas de precios y formas de cobro: por qué nada se borra y qué candados hay |
| [store-config.md](./store-config.md) | Configuración de la tienda: qué cambia el dueño, qué ajusta Nicore y por qué; quién entra a la tienda |
| [store-branding.md](./store-branding.md) | Personalización: los colores y la letra de la tienda, y por qué el texto de encima no se configura |
| [devices.md](./devices.md) | Los aparatos del mostrador: por qué el navegador no puede emparejar, el catálogo de hardware y el camino de vuelta del reporte |
| [global-search.md](./global-search.md) | La búsqueda de `Ctrl + K`: una consulta, once orígenes, trigramas y por qué no texto completo |
| [sale-returns.md](./sale-returns.md) | Devoluciones: qué las separa de una anulación, a dónde va la plata y el tope de lo ya devuelto |
| [store-credit.md](./store-credit.md) | **Diseño acordado, sin implementar.** Fiado: cuenta por tienda, movimiento por sucursal, límites y abonos |
| [accounting.md](./accounting.md) | Partida doble: motor de asientos, plan de cuentas, informes, cierre y conciliación |
| [dgi-nicaragua.md](./dgi-nicaragua.md) | **Investigación, sin implementar.** Qué exige la DGI (regímenes, IVA, IR, retenciones, anexos VET, facturación, libros), qué le falta a Nicore y en qué orden construirlo. Plantillas oficiales en `dgi-plantillas/` |
| [commissions.md](./commissions.md) | Comisiones ganadas al cobrar: motor de devengo, cómo interactúan las reglas, aprobar y liquidar |
| [staff.md](./staff.md) | Personal: expediente, contratos, sueldos, horario, asistencia y permisos |
| [modules.md](./modules.md) | Qué contiene y qué expone cada uno de los 22 módulos de dominio |
| [api.md](./api.md) | Referencia de operaciones GraphQL y endpoints REST |
| [exchange-rates.md](./exchange-rates.md) | Monedas, tasas de cambio con histórico y resolución por fecha |
| [realtime.md](./realtime.md) | WebSockets: handshake, salas y eventos |
| [environment.md](./environment.md) | Variables de entorno, validación Joi y cómo se consumen |
| [demo-seed.md](./demo-seed.md) | Tienda de demostración y auditoría del flujo: qué siembra, los cuatro fallos que encontró y las 37 invariantes que cruzan módulos |
| [development.md](./development.md) | Puesta en marcha, Docker, comandos y flujo de trabajo |

## Por dónde empezar

- **Vas a levantar el proyecto** → [development.md](./development.md)
- **Vas a escribir un módulo nuevo** → [standards.md](./standards.md), y usa `src/products/` como referencia viva
- **Vas a implementar lógica de negocio** → [database.md](./database.md) para entender el modelo, luego [entity-map.md](./entity-map.md) para localizar las clases
- **Vas a integrar un cliente** → [api.md](./api.md) y [auth.md](./auth.md)
