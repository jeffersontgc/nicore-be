import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigType } from '@nestjs/config';
import config from '../config';

/**
 * Conexión principal a PostgreSQL.
 * - autoLoadEntities: cada módulo registra sus entidades con forFeature.
 * - synchronize: siempre false — el esquema se gestiona con migraciones SQL.
 */
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [config.KEY],
      useFactory: (configService: ConfigType<typeof config>) => ({
        type: 'postgres',
        host: configService.postgres.host,
        port: configService.postgres.port,
        username: configService.postgres.username,
        password: configService.postgres.password,
        database: configService.postgres.database,
        autoLoadEntities: true,
        synchronize: false,
        logging: ['error'],
        extra: { max: 20 },
        ...(configService.postgres.ssl && {
          ssl: { rejectUnauthorized: false },
        }),
      }),
    }),
  ],
})
export class DatabaseModule {}
