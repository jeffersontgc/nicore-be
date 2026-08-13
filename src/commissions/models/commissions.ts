import { Field, Int, ObjectType } from '@nestjs/graphql';
import { CommissionEntry } from '../entities/commission-entry.entity';

/** Respuesta paginada de asientos de comisión. */
@ObjectType()
export class CommissionEntriesPaginated {
  @Field(() => [CommissionEntry])
  data: CommissionEntry[];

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
