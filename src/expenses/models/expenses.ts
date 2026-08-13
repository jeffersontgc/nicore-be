import { Field, Int, ObjectType } from '@nestjs/graphql';
import { Expense } from '../entities/expense.entity';

/** Respuesta paginada de gastos. */
@ObjectType()
export class ExpensesPaginated {
  @Field(() => [Expense])
  data: Expense[];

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
