import { Field, Int, ObjectType } from '@nestjs/graphql';
import { UserNotification } from '../entities/user-notification.entity';

/** Respuesta paginada de la bandeja de notificaciones del usuario. */
@ObjectType()
export class UserNotificationsPaginated {
  @Field(() => [UserNotification])
  data: UserNotification[];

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
