import { Field, Int, ObjectType } from '@nestjs/graphql';

import { UserStatus, UserTenantStatus } from '../../utils/enums';

/**
 * Una persona con acceso a la tienda.
 *
 * Fila plana y no la entidad `User`: la pantalla necesita en la misma línea
 * datos de tres tablas —la cuenta, la membresía y el rol— y devolver la entidad
 * obligaría a resolver relaciones que además exponen usuarios de otras tiendas.
 */
@ObjectType()
export class StoreUserRow {
  /** El de la **cuenta**. Identifica a la persona. */
  @Field(() => String) uuid: string;

  /**
   * El de la **membresía**, que es lo que se da y se quita.
   *
   * Van los dos porque son cosas distintas: la cuenta sigue existiendo cuando
   * se le retira el acceso a esta tienda, y podría tener acceso a otra.
   */
  @Field(() => String) membershipUuid: string;

  @Field(() => String) firstname: string;
  @Field(() => String) lastname: string;
  @Field(() => String) email: string;
  @Field(() => String, { nullable: true }) phone?: string;

  @Field(() => String) roleName: string;

  /** El dueño de la tienda. No se le puede quitar el acceso. */
  @Field(() => Boolean) isOwner: boolean;

  /**
   * El estado de la **membresía**, que es el portero de verdad.
   *
   * No confundir con `accountStatus`: la cuenta puede estar activa y el acceso
   * a esta tienda retirado. Es la distinción que hizo que una nómina contara a
   * un empleado liquidado.
   */
  @Field(() => UserTenantStatus) status: UserTenantStatus;

  /** El estado de la cuenta, que es de la persona y no de la tienda. */
  @Field(() => UserStatus) accountStatus: UserStatus;

  /** Su ficha de empleado, si la tiene. Enlaza con el expediente. */
  @Field(() => String, { nullable: true }) employeeUuid?: string;

  /** Última vez que entró **a esta tienda**. */
  @Field(() => Date, { nullable: true }) lastAccessAt?: Date;

  @Field(() => Date, { nullable: true }) lastLoginAt?: Date;
  @Field(() => Date) createdAt: Date;
}

@ObjectType()
export class StoreUsersView {
  @Field(() => [StoreUserRow]) data: StoreUserRow[];

  @Field(() => Int) total: number;
  @Field(() => Int) currentPage: number;
  @Field(() => Int, { nullable: true }) prevPage: number | null;
  @Field(() => Int, { nullable: true }) nextPage: number | null;
  @Field(() => Int) lastPage: number;

  /**
   * Cuántas de las del filtro tienen el acceso puesto.
   *
   * Del filtro y no de la página: la pregunta es cuánta gente puede entrar hoy,
   * y eso no se contesta con lo que quepa en pantalla.
   */
  @Field(() => Int) activeCount: number;

  /** Cuántas están fuera: ni entran ni pueden vender. */
  @Field(() => Int) blockedCount: number;
}
