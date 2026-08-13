import { Field, Int, ObjectType } from '@nestjs/graphql';
import { Store } from '../entities/store.entity';

/**
 * Respuesta paginada estándar para el listado de tiendas.
 */
@ObjectType()
export class StoresPaginated {
  @Field(() => [Store])
  data: Store[];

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
