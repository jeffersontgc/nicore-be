import { ObjectType, Field } from '@nestjs/graphql';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Tipo de retorno universal para mutaciones. */
@ObjectType()
export class SuccessResponse {
  @ApiProperty({ description: 'Estado de la operación', example: 'ok' })
  @Field(() => String)
  status: string;

  @ApiPropertyOptional({
    description: 'Identificador único (UUID) asociado opcional',
  })
  @Field(() => String, { nullable: true })
  uuid?: string;

  @ApiPropertyOptional({
    description: 'Mensaje descriptivo del resultado',
    example: 'Operación exitosa',
  })
  @Field(() => String, { nullable: true })
  message?: string;
}
