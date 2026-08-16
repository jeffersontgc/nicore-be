import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

import source from '../../../ormconfig';
import { RoleScope, UserStatus, UserTenantStatus } from '../../utils/enums';

/**
 * Siembra el usuario del console: el personal de Nicore.
 *
 * Va como script y no como migración porque lleva una contraseña. Una
 * migración se ejecuta igual en todos los entornos y queda en el repositorio;
 * una credencial de administrador no puede vivir ahí. Aquí se toma del entorno
 * y el script se corre a mano, una vez, donde haga falta:
 *
 *   SYSTEM_EMAIL=... SYSTEM_PASSWORD=... yarn seed:system
 *
 * Es idempotente: si el usuario ya existe, no lo toca y lo dice.
 */

const MIN_PASSWORD = 12;
const BCRYPT_ROUNDS = 12;

const seed = async (): Promise<void> => {
  const email = process.env.SYSTEM_EMAIL?.toLowerCase().trim();
  const password = process.env.SYSTEM_PASSWORD;
  const firstname = process.env.SYSTEM_FIRSTNAME ?? 'Nicore';
  const lastname = process.env.SYSTEM_LASTNAME ?? 'Plataforma';

  if (!email || !password) {
    throw new Error(
      'Faltan SYSTEM_EMAIL y SYSTEM_PASSWORD.\n' +
        '  Ejemplo: SYSTEM_EMAIL=admin@nicore.ni SYSTEM_PASSWORD=... yarn seed:system',
    );
  }

  // Esta cuenta abre la administración de todas las tiendas. Una contraseña
  // corta aquí es una llave maestra corta.
  if (password.length < MIN_PASSWORD) {
    throw new Error(
      `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`,
    );
  }

  await source.initialize();

  try {
    await source.transaction(async (manager) => {
      const existente: Array<{ id: string }> = await manager.query(
        `SELECT id FROM users WHERE email = $1 LIMIT 1`,
        [email],
      );

      if (existente.length > 0) {
        console.log(`El usuario ${email} ya existe. No se hizo nada.`);
        return;
      }

      const roles: Array<{ id: string }> = await manager.query(
        `SELECT id FROM roles WHERE code = 'SYSTEM' AND scope = $1 LIMIT 1`,
        [RoleScope.SYSTEM],
      );

      if (roles.length === 0) {
        throw new Error(
          'No existe el rol SYSTEM. Corré las migraciones antes: yarn migrations:run',
        );
      }

      const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

      const insertados: Array<{ id: string }> = await manager.query(
        `INSERT INTO users (uuid, firstname, lastname, email, password_hash, status, email_verified_at)
         VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
         RETURNING id`,
        [uuidv4(), firstname, lastname, email, passwordHash, UserStatus.ACTIVE],
      );

      const userId = insertados[0].id;

      // Sin membresía no hay sesión: JwtStrategy la exige para validar el token.
      // `is_owner` es false: no es dueño de ninguna tienda, administra la
      // plataforma.
      await manager.query(
        `INSERT INTO users_tenants (uuid, user_id, role_id, status, is_owner, joined_at, created_by)
         VALUES ($1, $2, $3, $4, false, CURRENT_TIMESTAMP, $2)`,
        [uuidv4(), userId, roles[0].id, UserTenantStatus.ACTIVE],
      );

      console.log(`Usuario de plataforma creado: ${email}`);
      console.log('Entra por el console (:3002) con signInConsole.');
    });
  } finally {
    await source.destroy();
  }
};

seed().catch((error: Error) => {
  console.error(`\n${error.message}\n`);
  process.exit(1);
});
