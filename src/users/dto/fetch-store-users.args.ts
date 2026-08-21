import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';

import { UserTenantStatus } from '../../utils/enums';

@ArgsType()
export class FetchStoreUsersArgs {
  /**
   * Obligatorio, y no es un descuido: es el argumento que lee `TenantGuard`
   * para comprobar que la tienda es de quien pregunta.
   */
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Nombre, apellido o correo. */
  @IsOptional()
  @IsString()
  @Length(1, 120)
  @Field(() => String, { nullable: true })
  search?: string;

  @IsOptional()
  @IsEnum(UserTenantStatus)
  @Field(() => UserTenantStatus, { nullable: true })
  status?: UserTenantStatus;

  /** Solo quienes no tienen ficha de empleado: cuentas sin expediente. */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  withoutEmployeeOnly?: boolean;

  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number = 1;

  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 20 })
  take: number = 20;
}
