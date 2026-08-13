import { Field, Int, ObjectType } from '@nestjs/graphql';
import { Sale } from '../entities/sale.entity';
import { SalesOrder } from '../entities/sales-order.entity';
import { SalesQuote } from '../entities/sales-quote.entity';

/** Respuesta paginada de ventas. */
@ObjectType()
export class SalesPaginated {
  @Field(() => [Sale])
  data: Sale[];

  @Field(() => Int)
  total: number;

  @Field(() => Int, { nullable: true })
  currentPage: number | null;

  @Field(() => Int, { nullable: true })
  prevPage: number | null;

  @Field(() => Int, { nullable: true })
  nextPage: number | null;

  @Field(() => Int, { nullable: true })
  lastPage: number | null;
}

/** Respuesta paginada de órdenes de venta. */
@ObjectType()
export class SalesOrdersPaginated {
  @Field(() => [SalesOrder])
  data: SalesOrder[];

  @Field(() => Int)
  total: number;

  @Field(() => Int, { nullable: true })
  currentPage: number | null;

  @Field(() => Int, { nullable: true })
  prevPage: number | null;

  @Field(() => Int, { nullable: true })
  nextPage: number | null;

  @Field(() => Int, { nullable: true })
  lastPage: number | null;
}

/** Respuesta paginada de cotizaciones de venta. */
@ObjectType()
export class SalesQuotesPaginated {
  @Field(() => [SalesQuote])
  data: SalesQuote[];

  @Field(() => Int)
  total: number;

  @Field(() => Int, { nullable: true })
  currentPage: number | null;

  @Field(() => Int, { nullable: true })
  prevPage: number | null;

  @Field(() => Int, { nullable: true })
  nextPage: number | null;

  @Field(() => Int, { nullable: true })
  lastPage: number | null;
}
