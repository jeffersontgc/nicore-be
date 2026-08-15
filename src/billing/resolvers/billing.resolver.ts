import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';

import { PlatformCharge } from '../entities/platform-charge.entity';
import { BillingService } from '../services/billing.service';
import {
  CollectionSummary,
  OverdueStoresPaginated,
  PlatformChargesPaginated,
} from '../models/billing';
import { FetchChargesArgs } from '../dto/fetch-charges.args';
import { FetchOverdueArgs } from '../dto/fetch-overdue.args';
import { RegisterPaymentInput } from '../dto/register-payment.input';
import { SuccessResponse } from '../../utils/models/success';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { PlatformAdminGuard } from '../../auth/guards/platform-admin.guard';

/**
 * Cobranza presencial. Es **administración de plataforma**, no consulta de
 * tienda: por eso no lleva `TenantGuard`. Estas consultas cruzan todos los
 * negocios a propósito —la lista de mora no tiene sentido acotada a uno— y
 * meterlas en el aislamiento multi-tenant obligaría a abrirle una excepción,
 * que es justo la condición que un día falla abierta y expone los datos de
 * todos los negocios a la vez (ver docs/plans-and-billing.md §8).
 *
 * El acceso queda restringido al personal de plataforma con
 * `PlatformAdminGuard` (rol de alcance `SYSTEM`). Sin él, cualquier usuario
 * autenticado vería la cartera completa de todos los clientes.
 */
@Resolver(() => PlatformCharge)
@UseGuards(GqlAuthGuard, PlatformAdminGuard)
export class BillingResolver {
  constructor(private readonly billingService: BillingService) {}

  // ─── Consultas ──────────────────────────────────────────────────────────────

  /** Lista de mora: quién debe, cuánto y desde cuándo. */
  @Query(() => OverdueStoresPaginated, { name: 'overdueStores' })
  findOverdue(@Args() args: FetchOverdueArgs) {
    return this.billingService.findOverdue(args);
  }

  /** Estado de cuenta de una tienda. */
  @Query(() => PlatformChargesPaginated, { name: 'storeCharges' })
  findChargesByStore(
    @Args('storeUuid', { type: () => String }) storeUuid: string,
    @Args() args: FetchChargesArgs,
  ) {
    return this.billingService.findChargesByStore(storeUuid, args);
  }

  /** Un cargo con todos sus pagos. */
  @Query(() => PlatformCharge, { name: 'platformCharge' })
  findOne(@Args('uuid', { type: () => String }) uuid: string) {
    return this.billingService.findOne(uuid);
  }

  /** Corte de recaudación: cuánto entró en un período y por qué método. */
  @Query(() => CollectionSummary, { name: 'collectionSummary' })
  findCollectionSummary(
    @Args('dateFrom', { type: () => String }) dateFrom: string,
    @Args('dateTo', { type: () => String }) dateTo: string,
  ) {
    return this.billingService.findCollectionSummary(dateFrom, dateTo);
  }

  // ─── Registro ───────────────────────────────────────────────────────────────

  /** Registra un cobro contra un cargo de plataforma. */
  @Mutation(() => SuccessResponse)
  registerPlatformPayment(
    @Args('input') input: RegisterPaymentInput,
  ): Promise<SuccessResponse> {
    return this.billingService.registerPayment(input);
  }
}
