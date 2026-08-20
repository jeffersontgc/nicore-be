import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import {
  FetchCustomerDirectoryArgs,
  FetchCustomerSalesArgs,
  FetchCustomerStatementArgs,
  FetchDebtorsArgs,
} from '../dto/fetch-customer-views.args';
import {
  AdjustCreditInput,
  CreateCustomerInput,
  CustomerAddressInput,
  RegisterCreditPaymentInput,
  SetCreditDueDateInput,
  SetCreditTermsInput,
  UpdateCustomerInput,
} from '../dto/customer.input';
import {
  CustomerDirectoryView,
  CustomerProfile,
  CustomerSalesView,
  CustomerStatementView,
  DebtorsView,
} from '../models/customer-views';
import { CreditPaymentsService } from '../services/credit-payments.service';
import { CustomerViewsService } from '../services/customer-views.service';
import { CustomersWriteService } from '../services/customers-write.service';

/**
 * Las pantallas de clientes y de cobranza.
 *
 * **Casi todo lo escribe cualquiera de la tienda.** Registrar a un cliente,
 * corregirle el teléfono y —sobre todo— **recibir un abono** es trabajo del
 * mostrador: quien está en la caja cuando el cliente llega a pagar es quien
 * tiene que poder registrarlo, y hacerlo esperar al dueño acaba con la plata en
 * la gaveta y la anotación en un papel.
 *
 * **Tres cosas son del dueño**, y las tres mueven dinero sin que nadie pague:
 *
 * - **`setCreditTerms`**, porque decidir a quién se le fía y hasta cuánto es la
 *   decisión de riesgo del negocio.
 * - **`adjustCustomerCredit`**, que es perdonar deuda. Un saldo que baja sin
 *   que haya entrado un peso tiene que llevar la firma del dueño.
 * - **`updateCustomer`**, que puede bloquear a un cliente y sacarlo del punto
 *   de venta de toda la tienda.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard)
export class CustomerViewsResolver {
  constructor(
    private readonly views: CustomerViewsService,
    private readonly write: CustomersWriteService,
    private readonly payments: CreditPaymentsService,
  ) {}

  // ─── Lectura ──────────────────────────────────────────────────────────────

  /** El directorio, con el saldo y el disponible de cada uno. */
  @Query(() => CustomerDirectoryView, { name: 'customerDirectory' })
  customerDirectory(
    @Tenant() scope: TenantScope,
    @Args() args: FetchCustomerDirectoryArgs,
  ): Promise<CustomerDirectoryView> {
    return this.views.findDirectory(scope, args);
  }

  /**
   * La ficha completa: datos, fiado, historial y hábito de pago.
   *
   * El `storeUuid` no lo lee este método —lo lee `TenantGuard` de los
   * argumentos—, pero tiene que estar declarado: un argumento que el esquema no
   * conoce se rechaza con un 400 antes de llegar al guard.
   */
  @Query(() => CustomerProfile, { name: 'customerProfile' })
  customerProfile(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<CustomerProfile> {
    return this.views.findProfile(scope, uuid);
  }

  /** El estado de cuenta del fiado, con saldo de arranque y de cierre. */
  @Query(() => CustomerStatementView, { name: 'customerStatement' })
  customerStatement(
    @Tenant() scope: TenantScope,
    @Args() args: FetchCustomerStatementArgs,
  ): Promise<CustomerStatementView> {
    return this.views.findStatement(scope, args);
  }

  /** Sus compras, con lo que se le fió en cada una. */
  @Query(() => CustomerSalesView, { name: 'customerSales' })
  customerSales(
    @Tenant() scope: TenantScope,
    @Args() args: FetchCustomerSalesArgs,
  ): Promise<CustomerSalesView> {
    return this.views.findSales(scope, args);
  }

  /** La cartera por cobrar, con su reparto por antigüedad. */
  @Query(() => DebtorsView, { name: 'creditDebtors' })
  creditDebtors(
    @Tenant() scope: TenantScope,
    @Args() args: FetchDebtorsArgs,
  ): Promise<DebtorsView> {
    return this.views.findDebtors(scope, args);
  }

  // ─── Escritura ────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  createCustomer(
    @Tenant() scope: TenantScope,
    @Args('input') input: CreateCustomerInput,
  ): Promise<SuccessResponse> {
    return this.write.create(scope, input);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  updateCustomer(
    @Tenant() scope: TenantScope,
    @Args('input') input: UpdateCustomerInput,
  ): Promise<SuccessResponse> {
    return this.write.update(scope, input);
  }

  /** A quién se le fía y hasta cuánto. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  setCustomerCreditTerms(
    @Tenant() scope: TenantScope,
    @Args('input') input: SetCreditTermsInput,
  ): Promise<SuccessResponse> {
    return this.write.setCreditTerms(scope, input);
  }

  @Mutation(() => SuccessResponse)
  addCustomerAddress(
    @Tenant() scope: TenantScope,
    @Args('input') input: CustomerAddressInput,
  ): Promise<SuccessResponse> {
    return this.write.addAddress(scope, input);
  }

  @Mutation(() => SuccessResponse)
  removeCustomerAddress(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.write.removeAddress(scope, uuid);
  }

  /** Un abono. En efectivo entra a la caja abierta de quien lo registra. */
  @Mutation(() => SuccessResponse)
  registerCreditPayment(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: RegisterCreditPaymentInput,
  ): Promise<SuccessResponse> {
    return this.payments.registerPayment(scope, Number(user.id), input);
  }

  /** Perdonar o corregir deuda. Exige motivo y lo firma el dueño. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  adjustCustomerCredit(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: AdjustCreditInput,
  ): Promise<SuccessResponse> {
    return this.payments.adjust(scope, Number(user.id), input);
  }

  /** Cuándo se espera el pago de un fiado concreto. */
  @Mutation(() => SuccessResponse)
  setCreditDueDate(
    @Tenant() scope: TenantScope,
    @Args('input') input: SetCreditDueDateInput,
  ): Promise<SuccessResponse> {
    return this.payments.setDueDate(scope, input);
  }
}
