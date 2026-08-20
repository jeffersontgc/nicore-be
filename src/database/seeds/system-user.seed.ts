import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

import source from '../../../ormconfig';
import { Role } from '../../roles/entities/role.entity';
import { UserTenant } from '../../users/entities/user-tenant.entity';
import { User } from '../../users/entities/user.entity';
import { RoleScope, UserStatus, UserTenantStatus } from '../../utils/enums';

/**
 * Seeder para generar el usuario Super Administrador del sistema utilizando TypeORM.
 */
const seedSuperAdmin = async (): Promise<void> => {
  const email = (process.env.SYSTEM_EMAIL || 'admin@admin.com')
    .toLowerCase()
    .trim();
  const password = process.env.SYSTEM_PASSWORD || 'Admin123456!';
  const firstname = process.env.SYSTEM_FIRSTNAME || 'Super';
  const lastname = process.env.SYSTEM_LASTNAME || 'Admin';

  await source.initialize();

  try {
    await source.transaction(async (manager) => {
      const userRepository = manager.getRepository(User);
      const roleRepository = manager.getRepository(Role);
      const userTenantRepository = manager.getRepository(UserTenant);

      const existingUser = await userRepository.findOne({ where: { email } });
      if (existingUser) {
        console.log(`El usuario super administrador (${email}) ya existe.`);
        return;
      }

      const systemRole = await roleRepository.findOne({
        where: { code: 'SYSTEM', scope: RoleScope.SYSTEM },
      });

      if (!systemRole) {
        throw new Error(
          'No existe el rol SYSTEM. Ejecuta las migraciones primero.',
        );
      }

      const passwordHash = await bcrypt.hash(password, 10);

      const user = userRepository.create({
        uuid: uuidv4(),
        firstname,
        lastname,
        email,
        passwordHash,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      });

      const savedUser = await userRepository.save(user);

      const userTenant = userTenantRepository.create({
        uuid: uuidv4(),
        userId: savedUser.id,
        roleId: systemRole.id,
        status: UserTenantStatus.ACTIVE,
        isOwner: false,
        joinedAt: new Date(),
        createdBy: savedUser.id,
      });

      await userTenantRepository.save(userTenant);

      console.log(`Super administrador creado con éxito: ${email}`);
    });
  } finally {
    await source.destroy();
  }
};

seedSuperAdmin().catch((error: Error) => {
  console.error(`Error al sembrar super administrador: ${error.message}`);
  process.exit(1);
});
