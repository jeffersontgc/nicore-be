import { Field, ObjectType } from '@nestjs/graphql';

/**
 * Alguien que dejó rastro en la auditoría de la tienda.
 *
 * Es un modelo propio y no la entidad `User` porque el desplegable de filtros
 * solo necesita a quién nombrar: devolver el usuario entero expondría correo,
 * estado y membresías para pintar una lista de nombres.
 */
@ObjectType()
export class AuditActor {
  @Field(() => String)
  uuid: string;

  /** Nombre y apellido; el correo si no tiene nombre cargado. */
  @Field(() => String)
  name: string;
}
