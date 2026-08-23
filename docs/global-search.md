# 🔎 La búsqueda global

Lo que contesta a `Ctrl + K`. Una consulta, once orígenes.

## Lo que había

Tres listas escritas a mano dentro del propio componente —dos clientes, tres
productos y dos ventas inventadas— y **ninguna consulta**. Buscaba de verdad
sobre datos falsos, y al elegir un resultado no navegaba a ningún lado.

## Un viaje, no once

Se resuelve con **una sola consulta** `UNION ALL`, cada rama con su `LIMIT` y
su índice. Once consultas en paralelo parecen igual de rápidas y no lo son: son
once idas y vueltas por cada tecla, y en una tableta detrás del router de una
pulpería eso se nota.

Cada rama va envuelta en su subconsulta con `LIMIT` para que Postgres corte
temprano usando el índice, en vez de materializar todo y ordenar al final.

## Trigramas, no texto completo

`to_tsvector` busca **palabras enteras**, y en un mostrador nadie escribe
palabras enteras: se teclea «marti» para el martillo, «274» para la venta
V-000274 y medio código de barras porque la pistola falló. Todo eso es
`ILIKE '%algo%'`, que sin índice lee la tabla entera y con un GIN de trigramas
se resuelve sin tocarla.

Son **24 índices**: uno por columna que se busca, más tres sobre expresión para
los nombres partidos en `firstname` + `lastname` + `business_name`. Ese último
detalle importa: quien busca escribe «roberto cuadra» de corrido, y sin indexar
la expresión concatenada esa búsqueda no puede usar ningún índice. El índice
sobre expresión solo sirve si la consulta escribe **exactamente** la misma
expresión, carácter por carácter.

## Cómo se ordena

Rango calculado en SQL: **igual** vale 100, **empieza por** 70, **contiene** 40.
Sin eso, buscar «274» devuelve la venta V-000274 en el puesto nueve, detrás de
ocho asientos que llevan 274 en medio del texto.

## Qué se busca

| Origen | Por qué vías |
|---|---|
| Productos | nombre, nombre de variante, SKU |
| Productos | **código de barras**, en su propia tabla |
| Clientes | nombre completo, teléfono, cédula |
| Ventas | número, nombre del cliente |
| Devoluciones, compras, gastos, entregas | su número, y el concepto donde lo hay |
| Proveedores, personal | nombre completo y código |
| Asientos y cuentas contables | número, descripción, código, nombre |

Las **ventas en pausa no salen**: son borradores con número `PAUSA-xxxx` que no
se cobraron, y colarlas entre los resultados hace dudar de si algo se vendió.

## El alcance

Las doce ramas filtran por `store_id` contra el alcance del token, en el `where`
y no después. Una búsqueda global es exactamente donde una fuga entre tiendas
pasaría desapercibida: nadie mira si entre veinte resultados se coló uno ajeno.

`yarn audit:busqueda` lo comprueba de dos formas: empíricamente cuando hay más
de una tienda sembrada, y **siempre** contando las ramas del `UNION ALL` contra
los filtros de tienda. Lo segundo es lo que se rompería el día que alguien añada
un origen nuevo y se olvide del filtro, que es exactamente cómo ocurren estas
fugas.

## Dos caracteres, mínimo

Con uno, los trigramas no discriminan y cualquier índice degenera en leer la
tabla. La pantalla no debería ni llamar, pero el servidor no se fía.

## La auditoría

```bash
yarn audit:busqueda   # con el servidor levantado
```

Veinticinco comprobaciones: que encuentre por cada vía, que cada resultado lleve
a algún sitio, que ordene lo exacto primero, que no devuelva borradores, que los
índices estén puestos, que ninguna búsqueda pase de 200 ms y que sin token se
rechace.

**Medir el tiempo no basta.** Con treinta productos, un recorrido secuencial
también contesta en un milisegundo: lo que distingue una consulta sana de una
que va a morir con treinta mil filas es el plan, no el reloj. Por eso la
auditoría mira también `EXPLAIN` y la existencia de los índices.
