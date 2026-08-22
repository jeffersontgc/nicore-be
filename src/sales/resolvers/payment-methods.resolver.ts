import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Resolver } from '@nestjs/graphql';

import { ReqInfo } from '../../audit/decorators/request-info.decorator';
import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import {
  CreatePaymentMethodInput,
  SetPaymentMethodActiveInput,
  UpdatePaymentMethodInput,
} from '../dto/payment-method.input';
import { PaymentMethod } from '../entities/payment-method.entity';
import { PaymentMethodsWriteService } from '../services/payment-methods-write.service';

/**
 * Mantener las formas de cobro.
 *
 * Solo el dueño: con qué se puede cobrar en el mostrador no es decisión de
 * quien está cobrando. La consulta `paymentMethods` sigue abierta a la tienda
 * —el punto de venta la necesita para pintar los botones— y solo la escritura
 * lleva `StoreOwnerGuard`.
 */
@Resolver(() => PaymentMethod)
@UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
export class PaymentMethodsResolver {
  constructor(private readonly write: PaymentMethodsWriteService) {}

  @Mutation(() => SuccessResponse)
  createPaymentMethod(
    @Tenant() scope: TenantScope,
    @Args('input') input: CreatePaymentMethodInput,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.write.create(scope, input, user.id, request);
  }

  /**
   * Cambia nombre, código y si exige el número de la operación.
   *
   * **El tipo no se toca**: el arqueo de un turno ya cerrado calcula lo que
   * entró por tarjeta y por transferencia uniendo al tipo actual, así que
   * cambiarlo reescribiría arqueos de hace meses. Si quedó mal, se retira ese
   * método y se crea otro.
   */
  @Mutation(() => SuccessResponse)
  updatePaymentMethod(
    @Tenant() scope: TenantScope,
    @Args('input') input: UpdatePaymentMethodInput,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.write.update(scope, input, user.id, request);
  }

  /** Retira o vuelve a ofrecer. Nunca deja la tienda sin ninguna activa. */
  @Mutation(() => SuccessResponse)
  setPaymentMethodActive(
    @Tenant() scope: TenantScope,
    @Args('input') input: SetPaymentMethodActiveInput,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.write.setActive(scope, input, user.id, request);
  }
}
