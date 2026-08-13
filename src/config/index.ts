import { registerAs } from '@nestjs/config';

/**
 * Configuración centralizada de la aplicación.
 * Todas las variables de entorno se consumen a través de este objeto tipado:
 *   @Inject(config.KEY) configService: ConfigType<typeof config>
 */
export default registerAs('config', () => ({
  port: parseInt(process.env.PORT || '3000', 10),
  postgres: {
    host: process.env.POSTGRES_HOST || 'localhost',
    port: parseInt(process.env.POSTGRES_PORT || '5432', 10),
    username: process.env.POSTGRES_USER || 'postgres',
    password: process.env.POSTGRES_PASSWORD || 'postgres',
    database: process.env.POSTGRES_DB || 'mystore',
    ssl: process.env.POSTGRES_SSL === 'true',
  },
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || '',
  },
  jwt: {
    secret: process.env.JWT_SECRET || 'super-secret',
    accessExpiration: process.env.JWT_ACCESS_EXPIRATION || '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'refresh-super-secret',
    refreshExpiration: process.env.JWT_REFRESH_EXPIRATION || '7d',
  },
  frontend: { url: process.env.FRONTEND_URL || 'http://localhost:3001' },
}));
