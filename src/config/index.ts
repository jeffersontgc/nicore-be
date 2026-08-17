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
  frontend: {
    /** Orígenes permitidos por CORS. Puede traer varios separados por coma. */
    url: process.env.FRONTEND_URL || 'http://localhost:3001',
    /**
     * Base de los enlaces que se mandan por correo.
     *
     * Va aparte de `url` porque aquella admite una lista y esta tiene que ser
     * **una sola dirección**: pegarle una ruta a `"http://a,http://b"` produce
     * un enlace roto, y el fallo solo se vería en la bandeja de quien lo
     * recibe. Si no se define, se toma el primer origen de la lista.
     */
    storeUrl:
      process.env.STORE_URL ||
      (process.env.FRONTEND_URL || 'http://localhost:3001')
        .split(',')[0]
        .trim(),
  },
  /**
   * Envío de correo.
   *
   * `driver` decide quién manda: `smtp` con las credenciales de abajo, o `log`,
   * que no manda nada y escribe el correo entero en la consola. `log` es el
   * valor por defecto **a propósito**: en desarrollo nadie quiere gastar la
   * cuota diaria ni mandarle correos de prueba a una dirección real, y una
   * configuración incompleta debe degradar a "no se envió y quedó anotado", no
   * a un fallo a mitad de una operación.
   *
   * Hoy el proveedor es Brevo por SMTP (300/día gratis, sin exigir dominio
   * propio: basta con verificar la dirección de envío). Al ser SMTP estándar,
   * cambiar de proveedor es tocar estas variables, no reescribir código.
   */
  mail: {
    driver: process.env.MAIL_DRIVER || 'log',
    host: process.env.MAIL_HOST || 'smtp-relay.brevo.com',
    port: parseInt(process.env.MAIL_PORT || '587', 10),
    user: process.env.MAIL_USER || '',
    password: process.env.MAIL_PASSWORD || '',
    from: process.env.MAIL_FROM || 'no-responder@nicore.ni',
    fromName: process.env.MAIL_FROM_NAME || 'Nicore',
  },
  /**
   * Vida del enlace de restablecimiento, en minutos.
   *
   * Una hora: suficiente para que alguien revise el correo cuando pueda, y
   * corto para que un enlace olvidado en la bandeja no siga sirviendo.
   */
  passwordResetTtlMinutes: parseInt(
    process.env.PASSWORD_RESET_TTL_MINUTES || '60',
    10,
  ),
  /**
   * Zona horaria de la plataforma. Es la de Nicore, no la de una tienda: se usa
   * para agrupar su propia cobranza por día y por mes.
   *
   * Postgres corre en UTC y Nicaragua es UTC−6, así que sin convertir, todo
   * cobro registrado después de las 6 de la tarde caería en el mes siguiente
   * el último día del mes — y la recaudación saldría mal sin ningún error.
   */
  timezone: process.env.PLATFORM_TIMEZONE || 'America/Managua',
}));
