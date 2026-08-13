import { ObjectType, Field, Float } from '@nestjs/graphql';

/**
 * Lo único que ve el dueño de una tienda suspendida, junto con la exportación
 * de su histórico. Incluye el contacto de cobro para que pueda regularizar sin
 * tener que buscarlo por su cuenta.
 */
@ObjectType()
export class SuspensionDetailModel {
  @Field(() => String) storeUuid: string;
  @Field(() => String) storeName: string;
  @Field(() => String) planName: string;
  @Field(() => String) reason: string;

  @Field(() => Date, { nullable: true }) suspendedAt: Date | null;

  /** Saldo pendiente sumando todos los cargos sin liquidar. */
  @Field(() => Float) totalDue: number;

  /** Vencimiento del cargo más antiguo sin pagar. */
  @Field(() => String, { nullable: true }) oldestDueDate: string | null;

  @Field(() => String, { nullable: true }) collectorName: string | null;
  @Field(() => String, { nullable: true }) collectorPhone: string | null;
}
