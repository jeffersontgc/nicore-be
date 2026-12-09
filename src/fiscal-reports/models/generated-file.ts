import { Field, Int, ObjectType } from '@nestjs/graphql';

/** Archivo generado en el servidor y entregado en base64 por GraphQL. */
@ObjectType()
export class GeneratedFile {
  @Field(() => String) fileName: string;
  @Field(() => String) mimeType: string;
  @Field(() => String) contentBase64: string;
  /** Filas de datos, sin el encabezado. */
  @Field(() => Int) rowCount: number;
  /** Filas con RUC inválido o sin número de documento. */
  @Field(() => Int) flaggedRowCount: number;
  @Field(() => String) layoutVersion: string;
}
