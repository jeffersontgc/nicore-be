import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { ThrottlerModule } from '@nestjs/throttler';
import { BullModule } from '@nestjs/bullmq';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { join } from 'path';
import * as Joi from 'joi';
import type { ValidationRule } from 'graphql';
import type { Request, Response } from 'express';
// graphql-depth-limit no publica tipos; se acota su firma al usarlo.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const depthLimit = require('graphql-depth-limit') as (
  max: number,
) => ValidationRule;

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { TenantModule } from './common/tenant/tenant.module';
import { MailModule } from './mail/mail.module';
import config from './config';

// Módulos transversales
import { AuthModule } from './auth/auth.module';
import { RealtimeModule } from './realtime/realtime.module';

// Módulos de negocio
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { SearchModule } from './search/search.module';
import { DevicesModule } from './devices/devices.module';
import { BrandingModule } from './branding/branding.module';
import { StoresModule } from './stores/stores.module';
import { EmployeesModule } from './employees/employees.module';
import { ProductsModule } from './products/products.module';
import { CustomersModule } from './customers/customers.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { SalesModule } from './sales/sales.module';
import { CashRegistersModule } from './cash-registers/cash-registers.module';
import { InventoryModule } from './inventory/inventory.module';
import { PurchasesModule } from './purchases/purchases.module';
import { DeliveriesModule } from './deliveries/deliveries.module';
import { AccountingModule } from './accounting/accounting.module';
import { ExpensesModule } from './expenses/expenses.module';
import { IrWithholdingsModule } from './ir-withholdings/ir-withholdings.module';
import { CommissionsModule } from './commissions/commissions.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AuditModule } from './audit/audit.module';
import { AttachmentsModule } from './attachments/attachments.module';
import { ExchangeRatesModule } from './exchange-rates/exchange-rates.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { BillingModule } from './billing/billing.module';
import { DashboardsModule } from './dashboards/dashboards.module';
import { FiscalReportsModule } from './fiscal-reports/fiscal-reports.module';

@Module({
  imports: [
    // Variables de entorno globales con validación Joi
    ConfigModule.forRoot({
      isGlobal: true,
      load: [config],
      validationSchema: Joi.object({
        PORT: Joi.number().default(3000),
        POSTGRES_HOST: Joi.string().required(),
        POSTGRES_PORT: Joi.number().default(5432),
        POSTGRES_USER: Joi.string().required(),
        POSTGRES_PASSWORD: Joi.string().required(),
        POSTGRES_DB: Joi.string().required(),
        POSTGRES_SSL: Joi.boolean().default(false),
        JWT_SECRET: Joi.string().min(32).required(),
        JWT_ACCESS_EXPIRATION: Joi.string().default('15m'),
        JWT_REFRESH_SECRET: Joi.string().min(32).required(),
        JWT_REFRESH_EXPIRATION: Joi.string().default('7d'),
        FRONTEND_URL: Joi.string().default('http://localhost:3001'),
        // Se valida aparte de FRONTEND_URL porque aquella acepta varios
        // orígenes separados por coma y esta tiene que ser una sola dirección:
        // es la base de los enlaces que se mandan por correo.
        STORE_URL: Joi.string().uri().optional(),
        REDIS_HOST: Joi.string().default('localhost'),
        REDIS_PORT: Joi.number().default(6379),
        REDIS_PASSWORD: Joi.string().allow('').default(''),
        MAIL_DRIVER: Joi.string().valid('log', 'smtp').default('log'),
        MAIL_HOST: Joi.string().default('smtp-relay.brevo.com'),
        MAIL_PORT: Joi.number().default(587),
        MAIL_USER: Joi.string().allow('').default(''),
        MAIL_PASSWORD: Joi.string().allow('').default(''),
        MAIL_FROM: Joi.string().email().default('no-responder@nicore.ni'),
        MAIL_FROM_NAME: Joi.string().default('Nicore'),
        PASSWORD_RESET_TTL_MINUTES: Joi.number().min(5).max(1440).default(60),
      }),
    }),
    // GraphQL en modo code-first
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      // En producción el esquema se genera en memoria: la imagen no trae `src/`
      // y el usuario sin privilegios no puede crearla para escribir el SDL.
      autoSchemaFile:
        process.env.NODE_ENV === 'production'
          ? true
          : join(process.cwd(), 'src/schema.graphql'),
      playground: process.env.GRAPHQL_PLAYGROUND === '1',
      introspection: process.env.GRAPHQL_PLAYGROUND === '1',
      validationRules: [depthLimit(7)],
      // Expone la petición y la respuesta HTTP a los resolvers (cookies, IP…).
      context: ({ req, res }: { req: Request; res: Response }) => ({
        req,
        res,
      }),
      // En producción no se devuelve el stacktrace: filtra rutas del servidor
      // y detalles internos al cliente.
      formatError: (formattedError) => {
        if (process.env.NODE_ENV !== 'production') return formattedError;
        const extensions = { ...formattedError.extensions };
        delete extensions.stacktrace;
        return { ...formattedError, extensions };
      },
    }),
    // Rate Limiting Global — 3 perfiles, solo activo en producción
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 100,
        skipIf: () => process.env.NODE_ENV !== 'production',
      },
      {
        name: 'auth',
        ttl: 900_000,
        limit: 30,
        skipIf: () => process.env.NODE_ENV !== 'production',
      },
      {
        name: 'strict',
        ttl: 900_000,
        limit: 15,
        skipIf: () => process.env.NODE_ENV !== 'production',
      },
    ]),
    DatabaseModule,
    // Cola de trabajos (BullMQ sobre Redis)
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        connection: {
          host: cfg.get<string>('config.redis.host'),
          port: cfg.get<number>('config.redis.port'),
          password: cfg.get<string>('config.redis.password') || undefined,
        },
      }),
    }),
    // Eventos de dominio entre módulos
    EventEmitterModule.forRoot({
      wildcard: true,
      delimiter: '.',
      maxListeners: 20,
    }),

    // Transversales
    // MailModule va antes que AuthModule porque es global y este lo usa para
    // el correo de restablecimiento.
    MailModule,
    TenantModule,
    AuthModule,
    RealtimeModule,

    // Negocio
    UsersModule,
    RolesModule,
    StoresModule,
    BrandingModule,
    DevicesModule,
    SearchModule,
    EmployeesModule,
    ProductsModule,
    CustomersModule,
    SuppliersModule,
    SalesModule,
    CashRegistersModule,
    InventoryModule,
    PurchasesModule,
    DeliveriesModule,
    AccountingModule,
    ExpensesModule,
    IrWithholdingsModule,
    FiscalReportsModule,
    CommissionsModule,
    NotificationsModule,
    AuditModule,
    AttachmentsModule,
    ExchangeRatesModule,

    // Comercial: planes, suscripciones y cobranza de plataforma
    SubscriptionsModule,
    DashboardsModule,
    BillingModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
