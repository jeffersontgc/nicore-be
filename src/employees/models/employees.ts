import { Field, Int, ObjectType } from '@nestjs/graphql';
import { Employee } from '../entities/employee.entity';

/** Respuesta paginada de empleados. */
@ObjectType()
export class EmployeesPaginated {
  @Field(() => [Employee])
  data: Employee[];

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
