import { Field, Int, ObjectType } from '@nestjs/graphql';
import { JournalEntry } from '../entities/journal-entry.entity';

/** Respuesta paginada de asientos contables. */
@ObjectType()
export class JournalEntriesPaginated {
  @Field(() => [JournalEntry])
  data: JournalEntry[];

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
