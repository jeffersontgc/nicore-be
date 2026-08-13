import { Field, Int, ObjectType } from '@nestjs/graphql';
import { Appointment } from '../entities/appointment.entity';

/** Respuesta paginada de citas. */
@ObjectType()
export class AppointmentsPaginated {
  @Field(() => [Appointment])
  data: Appointment[];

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
