import { Field, Int, ObjectType } from '@nestjs/graphql';
import { Supplier } from '../entities/supplier.entity';

/** Respuesta paginada de proveedores. */
@ObjectType()
export class SuppliersPaginated {
  @Field(() => [Supplier])
  data: Supplier[];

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
