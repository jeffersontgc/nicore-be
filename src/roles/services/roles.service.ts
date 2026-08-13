import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { Role } from '../entities/role.entity';
import { Permission } from '../entities/permission.entity';
import { RoleScope } from '../../utils/enums';

/**
 * Rol que recibe quien se registra por su cuenta: es dueño de su propio tenant.
 * Los usuarios invitados a una tienda existente reciben el rol de la invitación.
 */
export const OWNER_ROLE = {
  code: 'OWNER',
  name: 'Propietario',
  description: 'Dueño de la cuenta, con acceso total a sus tiendas',
  scope: RoleScope.STORE,
};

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
   * Devuelve el rol de propietario, creándolo la primera vez.
   * Evita que el registro de usuarios dependa de haber ejecutado un seed.
   * Recibe el `EntityManager` para participar en la transacción del llamador.
   */
  async resolveOwnerRole(manager: EntityManager): Promise<Role> {
    const roleRepo = manager.getRepository(Role);

    const existing = await roleRepo.findOne({
      where: { code: OWNER_ROLE.code, scope: OWNER_ROLE.scope },
    });
    if (existing) return existing;

    return roleRepo.save(
      roleRepo.create({
        uuid: uuidv4(),
        name: OWNER_ROLE.name,
        code: OWNER_ROLE.code,
        description: OWNER_ROLE.description,
        scope: OWNER_ROLE.scope,
        isSystem: true,
        isActive: true,
      }),
    );
  }

  /** Lista todos los permisos del sistema. */
  findAllPermissions(): Promise<Permission[]> {
    return this.permissionRepo.find({
      order: { module: 'ASC', action: 'ASC' },
    });
  }
}
