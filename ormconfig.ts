import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { config } from 'dotenv';

config();

const configService = new ConfigService();

/** DataSource usado exclusivamente por la CLI de TypeORM (migraciones). */
const source = new DataSource({
  type: 'postgres',
  host: configService.get('POSTGRES_HOST'),
  port: configService.get('POSTGRES_PORT'),
  username: configService.get('POSTGRES_USER'),
  password: configService.get('POSTGRES_PASSWORD'),
  database: configService.get('POSTGRES_DB'),
  synchronize: false,
  logging: false,
  migrations: ['src/database/migrations/*.ts'],
  migrationsTableName: 'migrations',
  entities: ['src/**/*.entity.ts'],
  ...(configService.get('POSTGRES_SSL') === 'true' && {
    ssl: { rejectUnauthorized: false },
  }),
  extra: {
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
    max: 20,
  },
});

export default source;
