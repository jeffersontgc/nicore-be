# 🏢 Aislamiento multi-tenant

Nicore es una sola instalación que atiende a muchos negocios: sus datos conviven en las mismas tablas, separados por `store_id`. Este documento describe cómo se garantiza que un negocio no vea nada de otro.

## La cadena de acceso

```
User ──< UserTenant >── Role          users_tenants = membresía del usuario en una cuenta
           │
           ├──< UserTenantStore >── Store          tiendas asignadas
           └── Store.userTenantId  ── Store        tiendas de las que la membresía es dueña
```

Una membresía llega a una tienda por dos vías: **ser su dueña** (`stores.user_tenant_id`) o **tenerla asignada** (`users_tenants_stores`). La segunda existe para el empleado que trabaja en una tienda concreta sin ser dueño de la cuenta.

## Filtrar no es autorizar

La distinción que gobierna todo el diseño:

- **Filtrar** es lo que hace la consulta cuando recibe `storeUuid`: acota el resultado.
- **Autorizar** es comprobar que el usuario tenía derecho a pedir ese filtro.

Si el `storeUuid` viene del cliente y nadie lo verifica, filtrar no protege nada: quien manda el parámetro elige su valor, y los uuid aparecen en cualquier respuesta de la API. Un empleado con token válido podría pedir la tienda de otro negocio y la consulta filtraría correctamente… por la tienda equivocada.

## Cómo se resuelve, en dos capas

### 1. La membresía viaja en el token y se revalida en cada petición

El access token lleva `tid`, el uuid de la membresía con la que se abrió la sesión. `JwtStrategy` la carga en cada petición:

```ts
const tenant = await this.userTenantRepo.findOne({
  where: {
    uuid: payload.tid,
    status: UserTenantStatus.ACTIVE,
    user: { uuid: payload.sub },     // ← la verificación vive aquí
  },
  relations: { user: true, role: true },
});
if (!tenant) throw new UnauthorizedException('Sesión sin membresía válida');
```

La comprobación de pertenencia está **dentro del `where`**, no en una condición aparte. Si la membresía no es de ese usuario o dejó de estar activa, la consulta no devuelve nada y la petición muere ahí. Al ser parte de cargar al usuario, no hay forma de olvidarla en un resolver.

Esto además hace que suspender a alguien en `users_tenants` le corte el acceso en la siguiente petición, sin esperar a que caduque su token.

El resultado (`ValidatedUser`) llega a todos los resolvers con el usuario, su membresía y su rol.

### 2. La tienda se elige por argumento y se verifica contra esa membresía

`TenantGuard` corre después del guard de autenticación, lee el `storeUuid` de los argumentos y construye el alcance:

```ts
@Resolver(() => Product)
@UseGuards(GqlAuthGuard, TenantGuard)
export class ProductsResolver {
  @Query(() => ProductsPaginated, { name: 'products' })
  products(@Tenant() scope: TenantScope, @Args() args: FetchProductsArgs) {
    return this.productsService.findAll(scope, args);
  }
}
```

Si el `storeUuid` no está entre las tiendas de la membresía, responde **403** antes de llegar al servicio. Se usa 403 y no 404 porque el usuario está autenticado y la tienda existe: simplemente no es suya, y fingir que no existe complicaría diagnosticar problemas reales de permisos.

El servicio recibe un `TenantScope` ya verificado y solo tiene que aplicarlo:

```ts
async findAll(scope: TenantScope, args: FetchProductsArgs) {
  const baseWhere: FindOptionsWhere<Product> = {
    storeId: In(scope.effectiveStoreIds),    // ← el alcance va primero
  };
  if (args.status) baseWhere.status = args.status;
  // …
}
```

`effectiveStoreIds` devuelve la tienda pedida si el cliente indicó una, y todas las de la membresía si no.

## El alcance entra en el `where`, no en un `if` posterior

En las búsquedas por uuid:

```ts
const product = await this.productRepo.findOne({
  where: { uuid, storeId: In(scope.effectiveStoreIds) },
});
if (!product) throw new NotFoundException(`Producto ${uuid} no encontrado`);
```

Un producto de otra tienda responde "no encontrado" en lugar de revelar que existe pero pertenece a otro negocio. Comprobar la pertenencia después de cargarlo filtraría igual, pero convertiría la respuesta en un oráculo de qué uuid existen.

## Caché

Las tiendas de una membresía se memorizan **60 segundos** en `TenantAccessService`. Una pantalla lanza varias consultas seguidas y no tiene sentido repetir la misma búsqueda; el TTL es corto para que retirar el acceso a una tienda surta efecto pronto. `invalidate(tenantId)` lo descarta antes, y debe llamarse al cambiar las tiendas de una membresía.

El caché es por proceso. En despliegue con varias instancias conviene moverlo a Redis, que ya está en la infraestructura.

## Cambiar de cuenta

Si un usuario pertenece a varias cuentas, `login` acepta `tenantUuid` para elegir con cuál abrir sesión. Si se omite, se usa la primera activa — el caso habitual, porque quien se registra por su cuenta tiene exactamente una. El `refresh` conserva la membresía de la sesión y la revalida en cada rotación.

## Qué falta

**El guard es obligatorio pero no automático.** Un resolver que olvide `TenantGuard` no recibirá alcance, y `@Tenant()` falla con un mensaje explícito en lugar de asumir "todas las tiendas" — un olvido rompe la petición en vez de filtrar datos. Aun así, la defensa definitiva sería **Row Level Security de Postgres**: políticas en la propia base que rechacen filas de otra tienda aunque el código olvide el filtro. Es el refuerzo natural cuando empiecen las mutaciones.

**El rol todavía no restringe nada.** `ValidatedUser.tenant.roleCode` está disponible, pero no hay guard que lo use. El aislamiento responde "de qué negocio son estos datos"; los permisos responderán "qué puede hacer esta persona dentro de su negocio".

## Un caso real: las consultas de usuarios

Las queries `users` y `user` iban detrás de **solo `GqlAuthGuard`**. Sin
`TenantGuard` y sin filtro en el servicio, cualquier sesión válida listaba las
cuentas de todos los negocios de la plataforma. Se comprobó con el token de una
vendedora de la tienda de demostración: devolvió los 9 usuarios de las 5
tiendas, con el correo del superadministrador incluido.

No aparecía en ninguna pantalla —el frontend no las consumía— y no rompía nada.
Es exactamente el modo en que este tipo de fallo sobrevive: **el aislamiento que
falta no da error**, solo devuelve de más.

Las dos se quitaron, junto con el `findAll` sin acotar del servicio, para que
nadie las vuelva a exponer conectando un resolver. Lo que las sustituye
—`storeUsersView`— recibe el `storeUuid` que `TenantGuard` verifica y filtra por
él en el `where`.

De aquí salen dos reglas prácticas:

- **Una consulta que devuelve entidades de un tenant lleva `TenantGuard`.** Si
  no recibe un argumento que el guard pueda verificar, es que le falta.
- **Auditar los guards uno a uno, no confiar en que las pantallas los
  ejerciten.** Estas dos llevaban meses abiertas porque ninguna pantalla las
  llamaba.
