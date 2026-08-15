import { ObjectType, Field, Float } from '@nestjs/graphql';

/**
 * Lo único que ve el dueño de una tienda suspendida, junto con la exportación
 * de su histórico: el motivo, desde cuándo y cuánto debe.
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
}
