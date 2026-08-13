import { Field, Int, ObjectType } from '@nestjs/graphql';
import { CashRegister } from '../entities/cash-register.entity';

/** Respuesta paginada de cajas registradoras. */
@ObjectType()
export class CashRegistersPaginated {
  @Field(() => [CashRegister])
  data: CashRegister[];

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
