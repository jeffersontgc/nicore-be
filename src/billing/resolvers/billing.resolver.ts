import { Resolver, Query, Mutation, Args } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';

import { PlatformCharge } from '../entities/platform-charge.entity';
import { BillingService } from '../services/billing.service';
import {
  ChargeGenerationResult,
  ChargeListPaginated,
  OverdueRefreshResult,
  CollectionSummary,
  OverdueStoresPaginated,
  PlatformChargesPaginated,
  PlatformPaymentsPaginated,
} from '../models/billing';
import { FetchChargesArgs } from '../dto/fetch-charges.args';
import { FetchOverdueArgs } from '../dto/fetch-overdue.args';
import { FetchPaymentsArgs } from '../dto/fetch-payments.args';
import { FetchPlatformChargesArgs } from '../dto/fetch-platform-charges.args';
import { RegisterPaymentInput } from '../dto/register-payment.input';
import {
  CancelChargeInput,
  GenerateChargesInput,
  ReactivateStoreInput,
  SuspendStoreInput,
} from '../dto/billing-actions.input';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import {
  ReqInfo,
  type RequestInfo,
} from '../../audit/decorators/request-info.decorator';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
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
  /** Todos los cargos, de todas las tiendas. Es la pantalla de `/cobranza`. */
  @Query(() => ChargeListPaginated, { name: 'platformCharges' })
  findAllCharges(@Args() args: FetchPlatformChargesArgs) {
    return this.billingService.findAllCharges(args);
  }

  /** Pagos cobrados, con su tienda y el período que saldaron. */
  @Query(() => PlatformPaymentsPaginated, { name: 'platformPayments' })
  findPayments(@Args() args: FetchPaymentsArgs) {
    return this.billingService.findPayments(args);
  }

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

  /**
   * Emite los cargos del período. Con `dryRun` devuelve el resumen sin
   * escribir nada, que es como conviene mirarlo antes de crear deuda a nombre
   * de clientes reales.
   */
  @Mutation(() => ChargeGenerationResult)
  generatePlatformCharges(
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: GenerateChargesInput,
  ): Promise<ChargeGenerationResult> {
    return this.billingService.generateCharges(input, user.id);
  }

  /**
   * Pone al día los estados de mora.
   *
   * Es el proceso que el resto del módulo daba por hecho: los listados calculan
   * la mora por fecha, pero los estados guardados no se movían solos. Conviene
   * correrlo a diario; la generación del mes ya lo llama por su cuenta.
   */
  @Mutation(() => OverdueRefreshResult)
  refreshOverdueStatuses(): Promise<OverdueRefreshResult> {
    return this.billingService.refreshOverdueStatuses();
  }

  /** Suspende una tienda por falta de pago. Es una decisión manual. */
  @Mutation(() => SuccessResponse)
  suspendStore(
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
    @Args('input') input: SuspendStoreInput,
  ): Promise<SuccessResponse> {
    return this.billingService.suspendStore(input, user.id, request);
  }

  /** Levanta una suspensión a mano. Cobrar ya reactiva solo. */
  @Mutation(() => SuccessResponse)
  reactivateStore(
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
    @Args('input') input: ReactivateStoreInput,
  ): Promise<SuccessResponse> {
    return this.billingService.reactivateStore(input, user.id, request);
  }

  /** Anula un cargo emitido por error. No borra: deja el rastro. */
  @Mutation(() => SuccessResponse)
  cancelPlatformCharge(
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
    @Args('input') input: CancelChargeInput,
  ): Promise<SuccessResponse> {
    return this.billingService.cancelCharge(input, user.id, request);
  }
}
