import { ObjectType, Field, Int } from '@nestjs/graphql';
import { ApiProperty } from '@nestjs/swagger';

/** Respuesta de la rotación de tokens (refresh). */
@ObjectType()
export class AccessTokenResponse {
  @ApiProperty({ description: 'Nuevo access token JWT' })
  @Field(() => String)
  accessToken: string;

  @ApiProperty({
    description: 'Segundos de validez del access token',
    example: 900,
  })
  @Field(() => Int)
  expiresIn: number;
}
