import { Field, Int, ObjectType } from '@nestjs/graphql';
import { InventoryBalance } from '../entities/inventory-balance.entity';
import { InventoryMovement } from '../entities/inventory-movement.entity';

/** Respuesta paginada de saldos de inventario. */
@ObjectType()
export class InventoryBalancesPaginated {
  @Field(() => [InventoryBalance])
  data: InventoryBalance[];

  @Field(() => Int)
  total: number;

  @Field(() => Int, { nullable: true })
  currentPage: number | null;

  @Field(() => Int, { nullable: true })
  prevPage: number | null;

  @Field(() => Int, { nullable: true })
  nextPage: number | null;

  @Field(() => Int, { nullable: true })
  lastPage: number | null;
}

/** Respuesta paginada de movimientos de inventario. */
@ObjectType()
export class InventoryMovementsPaginated {
  @Field(() => [InventoryMovement])
  data: InventoryMovement[];

  @Field(() => Int)
  total: number;

  @Field(() => Int, { nullable: true })
  currentPage: number | null;

  @Field(() => Int, { nullable: true })
  prevPage: number | null;

  @Field(() => Int, { nullable: true })
  nextPage: number | null;

  @Field(() => Int, { nullable: true })
  lastPage: number | null;
}
