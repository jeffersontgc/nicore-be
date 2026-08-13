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
import { RegisterExchangeRateInput } from '../dto/register-exchange-rate.input';
import { ExchangeRateSource } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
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
  constructor(private readonly exchangeRatesService: ExchangeRatesService) {}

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

  // ─── Registro ───────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  registerExchangeRate(
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: RegisterExchangeRateInput,
  ): Promise<SuccessResponse> {
    return this.exchangeRatesService.registerRate(input, user.uuid);
  }
}
