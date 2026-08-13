import { Field, Int, ObjectType } from '@nestjs/graphql';
import { Delivery } from '../entities/delivery.entity';

/** Respuesta paginada de entregas. */
@ObjectType()
export class DeliveriesPaginated {
  @Field(() => [Delivery])
  data: Delivery[];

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
