import { Field, InputType } from '@nestjs/graphql';
import { IsBoolean, IsUUID } from 'class-validator';

@InputType()
export class SetStoreUserAccessInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /**
   * El uuid de la **membresía**, no el de la cuenta.
   *
   * Lo que se da y se quita es el acceso a esta tienda; la cuenta no se toca.
   * Pedir el de la membresía lo hace explícito y evita el error de suspender la
   * cuenta de alguien que también trabaja en otra tienda.
   */
  @IsUUID()
  @Field(() => String)
  membershipUuid: string;

  @IsBoolean()
  @Field(() => Boolean)
  active: boolean;
}
