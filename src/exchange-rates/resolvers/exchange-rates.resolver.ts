import { Resolver, Query, Mutation, Args, Float } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';

import { ExchangeRate } from '../entities/exchange-rate.entity';
import { Currency } from '../entities/currency.entity';
import { ExchangeRatesService } from '../services/exchange-rates.service';
import {
  ExchangeRatesPaginated,
  ResolvedExchangeRate,
  CurrencyConversion,
} from '../models/exchange-rates';
import { FetchExchangeRatesArgs } from '../dto/fetch-exchange-rates.args';
import {
  FetchRatesViewArgs,
  FetchRateSummaryArgs,
} from '../dto/fetch-rate-views.args';
import {
  CurrencyRow,
  RatePairRow,
  RatesView,
  RateSummary,
} from '../models/rate-views';
import { RateViewsService } from '../services/rate-views.service';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { RegisterExchangeRateInput } from '../dto/register-exchange-rate.input';
import { ExchangeRateSource } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';

/**
 * TenantGuard verifica el `storeUuid` de los argumentos contra las tiendas del
 * usuario. Las tasas globales (sin tienda) son públicas para cualquier usuario
 * autenticado: la publicación oficial del banco central no es información de
 * un negocio concreto.
 */
@Resolver(() => ExchangeRate)
@UseGuards(GqlAuthGuard, TenantGuard)
export class ExchangeRatesResolver {
  constructor(
    private readonly exchangeRatesService: ExchangeRatesService,
    private readonly views: RateViewsService,
  ) {}

  // ─── Consultas ──────────────────────────────────────────────────────────────

  @Query(() => ExchangeRatesPaginated, { name: 'exchangeRates' })
  findAll(@Args() args: FetchExchangeRatesArgs) {
    return this.exchangeRatesService.findAll(args);
  }

  @Query(() => [Currency], { name: 'currencies' })
  findAllCurrencies() {
    return this.exchangeRatesService.findAllCurrencies();
  }

  /** Tasa aplicable a una fecha, con respaldo a la última anterior. */
  @Query(() => ResolvedExchangeRate, { name: 'exchangeRate' })
  resolveRate(
    @Args('from', { type: () => String }) from: string,
    @Args('to', { type: () => String }) to: string,
    @Args('date', { type: () => String }) date: string,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
    @Args('source', { type: () => ExchangeRateSource, nullable: true })
    source?: ExchangeRateSource,
  ) {
    return this.exchangeRatesService.resolveRate(
      from,
      to,
      date,
      storeUuid,
      source,
    );
  }

  /** Convierte un importe entre monedas usando la tasa de la fecha. */
  @Query(() => CurrencyConversion, { name: 'convertCurrency' })
  convert(
    @Args('amount', { type: () => Float }) amount: number,
    @Args('from', { type: () => String }) from: string,
    @Args('to', { type: () => String }) to: string,
    @Args('date', { type: () => String, nullable: true }) date?: string,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
  ) {
    return this.exchangeRatesService.convert(amount, from, to, date, storeUuid);
  }

  // ─── Las pantallas ──────────────────────────────────────────────────────────

  /**
   * El histórico con sus filtros, y la variación de cada fila.
   *
   * Trae las tasas globales y las de la tienda juntas, marcando cuál es cuál:
   * sin esa marca no se puede contestar "¿cuál estoy usando yo?".
   */
  @Query(() => RatesView, { name: 'ratesView' })
  ratesView(
    @Tenant() scope: TenantScope,
    @Args() args: FetchRatesViewArgs,
  ): Promise<RatesView> {
    return this.views.findAll(scope, args);
  }

  /** A cómo está el par, cuánto se movió y si falta registrar la de hoy. */
  @Query(() => RateSummary, { name: 'rateSummary' })
  rateSummary(
    @Tenant() scope: TenantScope,
    @Args() args: FetchRateSummaryArgs,
  ): Promise<RateSummary> {
    return this.views.findSummary(scope, args);
  }

  /** Los pares que ya tienen tasa. Es lo que se ofrece en el selector. */
  @Query(() => [RatePairRow], { name: 'ratePairs' })
  ratePairs(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<RatePairRow[]> {
    return this.views.findPairs(scope);
  }

  /** Las monedas del catálogo, marcando la de la tienda. */
  @Query(() => [CurrencyRow], { name: 'currencyOptions' })
  currencyOptions(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<CurrencyRow[]> {
    return this.views.findCurrencies(scope);
  }

  // ─── Registro ───────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  registerExchangeRate(
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: RegisterExchangeRateInput,
  ): Promise<SuccessResponse> {
    return this.exchangeRatesService.registerRate(input, user.uuid);
  }

  /**
   * Borra una tasa mal registrada.
   *
   * Solo las de la tienda: la publicación oficial la comparten todas, y si una
   * pudiera borrarla la quitaría de las demás. Una oficial mal capturada se
   * corrige registrándola otra vez, que el alta sobrescribe.
   */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  deleteExchangeRate(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.exchangeRatesService.deleteRate(scope, uuid);
  }
}
