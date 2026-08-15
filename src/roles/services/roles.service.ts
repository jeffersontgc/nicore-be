import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, EntityManager } from 'typeorm';
import { Role } from '../entities/role.entity';
import { Permission } from '../entities/permission.entity';
import { RoleScope } from '../../utils/enums';

/**
 * Los tres roles del sistema, sembrados por migración.
 *
 *   SYSTEM · plataforma — superadministrador de Nicore.
 *   OWNER  · tienda     — dueño del negocio.
 *   SELLER · tienda     — vendedor que opera el punto de venta.
 */
export const ROLE = {
  SYSTEM: 'SYSTEM',
  OWNER: 'OWNER',
  SELLER: 'SELLER',
} as const;

@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(Role) private readonly roleRepo: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepo: Repository<Permission>,
  ) {}

  /** Lista todos los roles activos. */
  findAll(): Promise<Role[]> {
    return this.roleRepo.find({
      where: { isActive: true },
      order: { name: 'ASC' },
    });
  }

  /** Busca un rol por uuid con sus permisos. */
  async findOne(uuid: string): Promise<Role> {
    const role = await this.roleRepo.findOne({
      where: { uuid },
      relations: { rolePermissions: { permission: true } },
    });
    if (!role) throw new NotFoundException(`Rol ${uuid} no encontrado`);
    return role;
  }

  /** Busca un rol por su código y alcance. */
  async findByCode(
    code: string,
    scope: RoleScope = RoleScope.STORE,
  ): Promise<Role> {
    const role = await this.roleRepo.findOne({ where: { code, scope } });
    if (!role) throw new NotFoundException(`Rol ${code} no encontrado`);
    return role;
  }

  /**
   * Busca un rol de tienda dentro de la transacción del llamador.
   *
   * Antes creaba el rol si no existía; ahora los tres vienen sembrados por
   * migración. Si falta, es que la base no está migrada, y fallar es mejor que
   * inventar un rol sin permisos que nadie revisó.
   */
  async findStoreRole(manager: EntityManager, code: string): Promise<Role> {
    const role = await manager
      .getRepository(Role)
      .findOne({ where: { code, scope: RoleScope.STORE } });

    if (!role) {
      throw new NotFoundException(
        `Rol ${code} no encontrado. ¿Se ejecutaron las migraciones?`,
      );
    }
    return role;
  }

  /** Lista todos los permisos del sistema. */
  findAllPermissions(): Promise<Permission[]> {
    return this.permissionRepo.find({
      order: { module: 'ASC', action: 'ASC' },
    });
  }
}
