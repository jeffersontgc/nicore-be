import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { CashMovement } from '../entities/cash-movement.entity';
import { CashRegisterSession } from '../entities/cash-register-session.entity';
import { CashSessionsPaginated } from '../models/cash-registers';
import { CashSessionSummary } from '../models/cash-session-summary';
import {
  CloseCashSessionInput,
  OpenCashSessionInput,
  RegisterCashMovementInput,
} from '../dto/cash-session.input';
import { FetchCashSessionsArgs } from '../dto/fetch-cash-sessions.args';
import { CashSessionsService } from '../services/cash-sessions.service';

/**
 * El turno de caja.
 *
 * Resolver aparte del de cajas registradoras porque son dos cosas distintas: la
 * caja es un mueble que se configura una vez, el turno es lo que pasa cada día
 * dentro de ella. Mezclarlos haría que consultar el catálogo de cajas y cerrar
 * un arqueo compartieran servicio.
 *
 * Todo va acotado por `TenantGuard`. **No lleva `StoreOwnerGuard`**: el que
 * abre y cierra caja es el cajero, no el dueño. La única operación reservada al
 * dueño es el retiro, y esa la comprueba el servicio.
 */
@Resolver(() => CashRegisterSession)
@UseGuards(GqlAuthGuard, TenantGuard)
export class CashSessionsResolver {
  constructor(private readonly sessions: CashSessionsService) {}

  /**
   * El turno abierto de quien pregunta, o null.
   *
   * Null no es un error: es la respuesta correcta cuando la caja está cerrada,
   * y es lo que el punto de venta usa para decidir si deja vender.
   */
  @Query(() => CashRegisterSession, { name: 'myCashSession', nullable: true })
  myCashSession(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('branchUuid', { type: () => String, nullable: true })
    branchUuid?: string,
  ): Promise<CashRegisterSession | null> {
    return this.sessions.currentSession(scope, user.id, branchUuid);
  }

  /** El arqueo: lo que debería haber en la gaveta, y lo que no está en ella. */
  @Query(() => CashSessionSummary, { name: 'cashSessionSummary' })
  cashSessionSummary(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('sessionUuid', { type: () => String }) sessionUuid: string,
  ): Promise<CashSessionSummary> {
    return this.sessions.summary(scope, sessionUuid);
  }

  /** El libro de movimientos del turno, en orden de ocurrencia. */
  @Query(() => [CashMovement], { name: 'cashMovements' })
  cashMovements(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('sessionUuid', { type: () => String }) sessionUuid: string,
  ): Promise<CashMovement[]> {
    return this.sessions.movements(scope, sessionUuid);
  }

  /**
   * El historial de turnos.
   *
   * Sin `StoreOwnerGuard` a propósito: el cajero necesita poder mirar su propio
   * turno de ayer —"¿cuánto me faltó?"— y el alcance de tienda ya impide ver
   * los de otro negocio.
   */
  @Query(() => CashSessionsPaginated, { name: 'cashSessions' })
  cashSessions(
    @Tenant() scope: TenantScope,
    @Args() args: FetchCashSessionsArgs,
  ): Promise<CashSessionsPaginated> {
    return this.sessions.findAll(scope, args);
  }

  @Query(() => CashRegisterSession, { name: 'cashSession' })
  cashSession(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('sessionUuid', { type: () => String }) sessionUuid: string,
  ): Promise<CashRegisterSession> {
    return this.sessions.findOne(scope, sessionUuid);
  }

  @Mutation(() => CashRegisterSession)
  openCashSession(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: OpenCashSessionInput,
  ): Promise<CashRegisterSession> {
    return this.sessions.open(scope, user.id, input);
  }

  @Mutation(() => CashRegisterSession)
  closeCashSession(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CloseCashSessionInput,
  ): Promise<CashRegisterSession> {
    return this.sessions.close(scope, user.id, user.tenant.isOwner, input);
  }

  /** Retiro o ingreso de cambio. El retiro solo lo puede hacer el dueño. */
  @Mutation(() => CashMovement)
  registerCashMovement(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: RegisterCashMovementInput,
  ): Promise<CashMovement> {
    return this.sessions.registerMovement(
      scope,
      user.id,
      user.tenant.isOwner,
      input,
    );
  }
}
