import { ObjectType, Field, Int } from '@nestjs/graphql';
import { ApiProperty } from '@nestjs/swagger';
import { User } from '../../users/entities/user.entity';

/**
 * Respuesta de autenticación. El refresh token NO viaja en el cuerpo: se envía
 * en una cookie httpOnly para que no sea accesible desde JavaScript.
 */
@ObjectType()
export class AuthResponse {
  @ApiProperty({ description: 'Access token JWT de vida corta' })
  @Field(() => String)
  accessToken: string;

  @ApiProperty({
    description: 'Segundos de validez del access token',
    example: 900,
  })
  @Field(() => Int)
  expiresIn: number;

  @ApiProperty({ description: 'Usuario autenticado' })
  @Field(() => User)
  user: User;
}
