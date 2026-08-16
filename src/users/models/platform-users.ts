import { Field, Int, ObjectType } from '@nestjs/graphql';
import { UserStatus } from '../../utils/enums';

/**
 * Personal de Nicore con acceso al console.
 *
 * Modelo propio y no la entidad `User`: aquí no interesan sus membresías ni
 * sus tiendas —no tiene—, sino quién es y si puede entrar.
 */
@ObjectType()
export class PlatformUserRow {
  @Field(() => String) uuid: string;
  @Field(() => String) firstname: string;
  @Field(() => String) lastname: string;
  @Field(() => String) email: string;
  @Field(() => String, { nullable: true }) phone?: string | null;
  @Field(() => UserStatus) status: UserStatus;
  @Field(() => String) createdAt: string;
  /** Nulo si nunca entró. */
  @Field(() => String, { nullable: true }) lastLoginAt?: string | null;
}

@ObjectType()
export class PlatformUsersPaginated {
  @Field(() => [PlatformUserRow]) data: PlatformUserRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
}
