import { ArgsType, Field, Int } from '@nestjs/graphql';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { StoreStatus, SubscriptionStatus } from '../../utils/enums';

/**
 * Argumentos del listado de tiendas del console.
 *
 * No lleva `storeUuid`: esta consulta es de plataforma y no se acota a una
 * membresía, así que no hay tienda que verificar. La restricción la pone
 * `PlatformAdminGuard`.
 */
@ArgsType()
export class FetchPlatformStoresArgs {
  /** Página a consultar (comienza en 1). */
  @IsInt()
  @Min(1)
  @Field(() => Int, { defaultValue: 1 })
  page: number;

  /**
   * Registros por página, con techo.
   *
   * El máximo no es decoración: sin él, un `take: 100000` obliga a la base a
   * materializar la tabla entera y basta una petición para tumbar el panel.
   */
  @IsInt()
  @Min(1)
  @Max(100)
  @Field(() => Int, { defaultValue: 20 })
  take: number;

  /**
   * Busca por nombre y razón social de la tienda, y por el correo del dueño.
   *
   * Son los tres datos con los que el superadministrador identifica a un
   * cliente cuando llama por teléfono.
   */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Field(() => String, { nullable: true })
  search?: string;

  /** Estado operativo de la tienda. */
  @IsOptional()
  @IsEnum(StoreStatus)
  @Field(() => StoreStatus, { nullable: true })
  status?: StoreStatus;

  /**
   * Estado comercial de la suscripción. Es el filtro que más se usa: la lista
   * de mora y la de trials por vencer salen de aquí.
   */
  @IsOptional()
  @IsEnum(SubscriptionStatus)
  @Field(() => SubscriptionStatus, { nullable: true })
  subscriptionStatus?: SubscriptionStatus;

  /** Código del plan contratado (`TRIAL`, `BASIC`, `FULL`). */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Field(() => String, { nullable: true })
  planCode?: string;

  /** Giro del negocio, por uuid del tipo. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  businessTypeUuid?: string;
}
