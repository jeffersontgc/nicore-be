# 🗄️ Base de datos

## Origen del esquema

El esquema completo proviene del diagrama `mystoresystem.sql` en la raíz del repositorio: **66 tipos ENUM, 134 tablas, 327 llaves foráneas** e índices.

Ese archivo se tradujo a dos artefactos que sí forman parte del código:

1. **`src/utils/enums.ts`** — los 66 enums como enums de TypeScript, registrados en GraphQL con `registerEnumType`.
2. **`src/database/migrations/1755000000000-InitialSchema.ts`** — la migración inicial que crea todo el esquema.

Y a partir de ahí, una entidad TypeORM por tabla, repartidas en 19 módulos. El mapa canónico tabla → módulo → clase → archivo está en [entity-map.md](./entity-map.md).

## Migraciones

`synchronize` está **desactivado**. Los cambios de esquema siempre pasan por una migración.

```bash
yarn migrations:run       # aplica las pendientes
yarn migrations:revert    # revierte la última
yarn migrations:create src/database/migrations/NombreDescriptivo
yarn migrations:generate src/database/migrations/NombreDescriptivo  # diff entidades ↔ BD
```

La CLI usa `ormconfig.ts` (raíz), que lee las variables de `.env` por su cuenta — es independiente de la conexión que usa la aplicación (`src/database/database.module.ts`).

Convención de nombres: `<timestamp>-<NombrePascalCase>.ts`, con la clase `NombrePascalCaseTimestamp` y una propiedad `name` explícita.

## Convenciones de mapeo

| Concepto | Regla |
|---|---|
| Tabla | plural snake_case (`product_variants`) |
| Clase | singular PascalCase (`ProductVariant`) |
| Columna | snake_case declarada explícitamente: `@Column({ name: 'cost_price' }) costPrice` |
| PK | `id bigint` — `@PrimaryGeneratedColumn({ type: 'bigint' })` + `@HideField()` |
| Identificador público | `uuid` — único, expuesto en toda la API |
| Timestamps | `created_at` / `updated_at` / `deleted_at` con `@CreateDateColumn` / `@UpdateDateColumn` / `@DeleteDateColumn` |
| Borrado | lógico (`softDelete`) donde la tabla tiene `deleted_at` |
| Enums | `@Column({ type: 'enum', enum: X, enumName: 'nombre_en_postgres' })` |
| Decimales | `numeric(15,2)` → `@Column({ type: 'numeric', precision: 15, scale: 2 })`, expuesto como `Float` |
| Fechas sin hora | `date` → `@Column({ type: 'date' })`, expuesto como `String` |
| JSON | `jsonb` → `@Field(() => GraphQLJSON, { nullable: true })` |

### Relaciones

Cada llave foránea se declara **dos veces**: la columna escalar oculta y la relación.

```ts
@Column({ name: 'category_id', type: 'bigint', nullable: true })
@HideField()
categoryId?: number;

@ManyToOne(() => Category, { onDelete: 'SET NULL', nullable: true })
@JoinColumn({ name: 'category_id' })
@Field(() => Category, { nullable: true })
category?: Relation<Category>;
```

El escalar permite filtrar y asignar sin cargar la entidad relacionada; la relación permite navegar. El `onDelete` replica el `ON DELETE` del SQL original (`CASCADE`, `SET NULL`, `RESTRICT`).

Las llaves foráneas cuyo nombre no termina en `_id` (`created_by`, `approved_by`, `changed_by`…) mantienen el escalar en camelCase y nombran la relación de forma descriptiva: `createdBy` + `createdByUser`.

## Áreas del modelo

| Área | Tablas | Núcleo |
|---|---|---|
| Identidad y acceso | 9 | `users`, `user_sessions`, `users_tenants`, `roles`, `permissions` |
| Organización | 6 | `stores`, `store_branches`, `store_settings`, `document_sequences` |
| Recursos humanos | 14 | `employees`, contratos, horarios, asistencia, permisos laborales |
| Catálogo | 11 | `products`, `product_variants`, `categories`, `brands`, `taxes`, listas de precios |
| Clientes | 4 | `customers`, direcciones, cuenta de crédito |
| Ventas | 19 | cotización → orden → venta, pagos, devoluciones, promociones |
| Caja | 3 | `cash_registers`, sesiones, movimientos |
| Inventario | 11 | balances, movimientos, lotes/series, ajustes, traslados, conteos, reservas |
| Proveedores | 6 | `suppliers`, contactos, productos, cuenta corriente |
| Compras | 10 | orden → recepción → compra, pagos, devoluciones |
| Comisiones | 4 | planes, reglas, asignaciones, devengos |
| Contabilidad | 9 | plan de cuentas, asientos, periodos, bancos, conciliación |
| Gastos | 4 | `expenses`, categorías, líneas, pagos |
| Servicios y citas | 6 | `services`, `appointments`, agenda por empleado |
| Entregas | 4 | `deliveries`, ítems, direcciones, historial |
| Notificaciones | 10 | plantillas, envíos multicanal, preferencias, dispositivos |
| Auditoría | 3 | `audit_logs`, cambios campo a campo, claves de idempotencia |
| Adjuntos | 1 | `attachments` polimórfico |

## Multi-tenancy

El aislamiento es por **tienda** (`store_id`), presente en casi todas las tablas de negocio. La cadena de acceso es:

```
User ──< UserTenant >── Role
           │
           ├──< UserTenantStore  >── Store
           └──< UserTenantBranch >── StoreBranch
```

Un usuario tiene una o más membresías (`users_tenants`); cada membresía tiene un rol y da acceso a un conjunto de tiendas y sucursales. **El filtrado automático por tienda en las consultas todavía no está implementado** — hoy los servicios aceptan `storeUuid` como filtro explícito.
