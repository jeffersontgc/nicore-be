import { Field, Int, ObjectType } from '@nestjs/graphql';
import { PurchaseOrder } from '../entities/purchase-order.entity';
import { Purchase } from '../entities/purchase.entity';

/** Respuesta paginada de compras. */
@ObjectType()
export class PurchasesPaginated {
  @Field(() => [Purchase])
  data: Purchase[];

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

/** Respuesta paginada de órdenes de compra. */
@ObjectType()
export class PurchaseOrdersPaginated {
  @Field(() => [PurchaseOrder])
  data: PurchaseOrder[];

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
