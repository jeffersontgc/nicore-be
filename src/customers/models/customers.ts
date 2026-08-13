import { Field, Int, ObjectType } from '@nestjs/graphql';
import { Customer } from '../entities/customer.entity';

/** Respuesta paginada de clientes. */
@ObjectType()
export class CustomersPaginated {
  @Field(() => [Customer])
  data: Customer[];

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
