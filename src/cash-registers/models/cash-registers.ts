import { Field, Int, ObjectType } from '@nestjs/graphql';
import { CashRegister } from '../entities/cash-register.entity';
import { CashRegisterSession } from '../entities/cash-register-session.entity';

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

/** Respuesta paginada del historial de turnos de caja. */
@ObjectType()
export class CashSessionsPaginated {
  @Field(() => [CashRegisterSession])
  data: CashRegisterSession[];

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
