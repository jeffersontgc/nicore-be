import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ExchangeRate } from './entities/exchange-rate.entity';
import { Currency } from './entities/currency.entity';
import { Store } from '../stores/entities/store.entity';
import { User } from '../users/entities/user.entity';
import { ExchangeRatesService } from './services/exchange-rates.service';
import { ExchangeRatesResolver } from './resolvers/exchange-rates.resolver';

@Module({
  imports: [TypeOrmModule.forFeature([ExchangeRate, Currency, Store, User])],
  providers: [ExchangeRatesService, ExchangeRatesResolver],
  exports: [TypeOrmModule, ExchangeRatesService],
})
export class ExchangeRatesModule {}
