# 📐 Estándares de construcción de módulos

Este documento es la **especificación normativa** para construir cualquier módulo del backend. Todo módulo nuevo debe seguir estas plantillas al pie de la letra.

## 1. Estructura de carpetas

```
src/<modulo>/                     # plural, kebab-case (users, price-lists…)
├── <modulo>.module.ts
├── dto/                          # *.input.ts (mutaciones) | *.args.ts (queries @ArgsType)
├── entities/                     # *.entity.ts — TypeORM + @ObjectType en la MISMA clase
├── models/                       # tipos @ObjectType de respuesta (paginación) — nombre plural sin sufijo: users.ts
├── resolvers/                    # <modulo>.resolver.ts
└── services/                     # <modulo>.service.ts
```

Excepción: `auth/` tiene `auth.module.ts`, `auth.service.ts`, `auth.resolver.ts` y `auth.controller.ts` en la raíz del módulo, con subcarpetas `decorators/`, `dto/`, `guards/`, `models/`, `strategies/`.

## 2. Entidades

Reglas:

- Clase **singular** (`Product` → tabla `products`). Decoradores `@Entity({ name: 'tabla' })` + `@ObjectType()` en la misma clase.
- `id` numérico interno: `@PrimaryGeneratedColumn({ type: 'bigint' })` + `@HideField()`. **Nunca** se expone en GraphQL.
- `uuid` es el identificador público: `@Column({ type: 'uuid', unique: true })` + `@Field(() => String)`. Se genera con `uuidv4()` en el servicio al crear.
- Columnas snake_case **siempre** con `@Column({ name: 'snake_case' })` explícito (no hay naming strategy). Propiedad en camelCase.
- Timestamps (los nombres de columna vienen del SQL en snake_case):
  - `@CreateDateColumn({ name: 'created_at', type: 'timestamptz' })`
  - `@UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })`
  - `@DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })` + `@HideField()` (solo si la tabla tiene `deleted_at`)
  - Si la tabla solo tiene `created_at`, no declarar updated/deleted.
- Enums: `@Column({ name: 'x', type: 'enum', enum: XEnum, enumName: 'x_enum_db', default: XEnum.VALOR })` + `@Field(() => XEnum)`. Los enums viven **todos** en `src/utils/enums.ts` (ya generados y registrados con `registerEnumType`). `enumName` debe ser el nombre del tipo en Postgres (ej. `user_status`).
- Numéricos: `numeric(15,2)` → `@Column({ type: 'numeric', precision: 15, scale: 2, default: 0 })` con propiedad `number`. `bigint` FK → `@Column({ name: 'x_id', type: 'bigint', nullable })` + `@HideField()`.
- Relaciones — declarar **ambos**: la columna escalar oculta y la relación:

```ts
@Column({ name: 'category_id', type: 'bigint', nullable: true })
@HideField()
categoryId?: number;

@ManyToOne(() => Category, { onDelete: 'SET NULL', nullable: true })
@JoinColumn({ name: 'category_id' })
@Field(() => Category, { nullable: true })
category?: Relation<Category>;
```

- `onDelete` debe reflejar el `ON DELETE` del FK en el SQL (`CASCADE`, `SET NULL`, `RESTRICT`).
- Inversas `@OneToMany` solo cuando aportan valor de navegación, siempre `@HideField()` u ocultas salvo que la API las necesite.
- Tablas de unión con PK compuesta (ej. `role_permissions`): entidad con `@PrimaryColumn` por cada columna + `@ManyToOne` correspondientes.
- JSDoc en español encabezando cada entidad describiendo la tabla.
- Importar siempre `Relation<T>` de typeorm para tipos de relación (evita ciclos de metadata).
- Las referencias a entidades de **otros módulos** deben usar exactamente las clases y rutas de `docs/entity-map.md`.

## 3. DTOs

- `create-<x>.input.ts` → `@InputType() class CreateXInput`. Orden de decoradores: class-validator → `@Field`.
- Las relaciones se pasan como `<nombre>Uuid: string` (`@IsUUID()`), nunca ids numéricos.
- `update-<x>.input.ts` repite los campos como opcionales + `uuid` requerido (sin `PartialType`).
- `fetch-<xs>.args.ts` → `@ArgsType() class FetchXsArgs` con `page` (default 1), `take` (default 20), `search?` y filtros propios.

## 4. Servicios

- `@Injectable()`, repositorios inyectados con `@InjectRepository(X) private readonly xRepo: Repository<X>`.
- Errores con `NotFoundException` / `BadRequestException` / `ForbiddenException`, mensajes en español.
- Borrado con `softDelete` (si la tabla tiene `deleted_at`).
- Paginación estándar:

```ts
async findAll(args: FetchXsArgs) {
  const { page, take, search } = args;
  const skip = (page - 1) * take;
  const [data, total] = await this.xRepo.findAndCount({
    where: search ? [{ name: ILike(`%${search}%`) }] : {},
    skip, take,
    order: { createdAt: 'DESC' },
  });
  const lastPage = Math.ceil(total / take);
  return {
    data, total,
    currentPage: page,
    prevPage: page - 1 < 1 ? null : page - 1,
    nextPage: page + 1 > lastPage ? null : page + 1,
    lastPage,
  };
}

async findOne(uuid: string): Promise<X> {
  const x = await this.xRepo.findOne({ where: { uuid }, relations: { /* directas */ } });
  if (!x) throw new NotFoundException(`X ${uuid} no encontrado`);
  return x;
}
```

## 4.1 Aislamiento por tienda (obligatorio)

Toda consulta sobre entidades con `store_id` debe ir acotada al alcance de la petición. No es opcional: sin esto, un negocio ve los datos de otro. El detalle está en [multi-tenant.md](./multi-tenant.md).

En el **resolver**, el guard va a nivel de clase y el alcance entra como primer parámetro:

```ts
@Resolver(() => X)
@UseGuards(GqlAuthGuard, TenantGuard)
export class XsResolver {
  @Query(() => XsPaginated, { name: 'xs' })
  findAll(@Tenant() scope: TenantScope, @Args() args: FetchXsArgs) {
    return this.xsService.findAll(scope, args);
  }
}
```

En el **servicio**, el alcance va dentro del `where`, antes que cualquier otro filtro:

```ts
async findAll(scope: TenantScope, args: FetchXsArgs) {
  const baseWhere: FindOptionsWhere<X> = { storeId: In(scope.effectiveStoreIds) };
  if (args.status) baseWhere.status = args.status;
  // …
}

async findOne(scope: TenantScope, uuid: string): Promise<X> {
  const x = await this.xRepo.findOne({
    where: { uuid, storeId: In(scope.effectiveStoreIds) },
  });
  if (!x) throw new NotFoundException(`X ${uuid} no encontrado`);
  return x;
}
```

Reglas:

- El `storeUuid` de los args **se conserva**: es lo que lee `TenantGuard` para verificarlo. Nunca se usa directamente en el `where` del servicio.
- En `findOne` el alcance va **dentro** del `where`, no en una comprobación posterior: un registro ajeno debe responder "no encontrado", no delatar que existe.
- Si un argumento solo existe para el esquema y lo consume el guard, se nombra `_storeUuid`.
- Entidades sin `store_id` que cuelgan de otra (direcciones, contactos, líneas) se acotan validando el padre.
- Los catálogos globales (`business_types`, `currencies`) no se filtran.

## 5. Resolvers

- `@Resolver(() => Entidad)`; la entidad ES el tipo GraphQL.
- Queries con nombre explícito: `@Query(() => XsPaginated, { name: 'xs' })` / `@Query(() => X, { name: 'x' })`.
- Toda mutación retorna `SuccessResponse` (`src/utils/models/success.ts`).
- Auth por método: `@UseGuards(GqlAuthGuard)` — no hay guard global.
- Identificador público siempre `uuid`.

## 6. Models (paginación)

`src/<modulo>/models/<plural>.ts`:

```ts
@ObjectType()
export class XsPaginated {
  @Field(() => [X]) data: X[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}
```

## 7. Módulo

```ts
@Module({
  imports: [TypeOrmModule.forFeature([/* entidades propias + foráneas que use el servicio */])],
  providers: [XsService, XsResolver],
  exports: [TypeOrmModule, XsService],
})
export class XsModule {}
```

Las entidades foráneas se registran **directamente en `forFeature`** (no se importa el módulo dueño) para evitar dependencias circulares.

## 8. Convenciones generales

| Cosa | Convención |
|---|---|
| Archivos | kebab-case + sufijo de rol (`price-list.entity.ts`, `create-product.input.ts`) |
| Clases | PascalCase con sufijo (`ProductsService`, `CreateProductInput`, `ProductsPaginated`) |
| Queries GQL | camelCase explícito (`products`, `product`, `myX` para el usuario autenticado) |
| Mutaciones | verbo primero (`createProduct`, `updateMyProfile`) |
| Idioma | Identificadores en inglés; comentarios, JSDoc y mensajes de error en español |
| Formato | Prettier `singleQuote: true, trailingComma: all` |
