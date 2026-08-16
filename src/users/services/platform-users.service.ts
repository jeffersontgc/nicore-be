import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

import { ROLE, RolesService } from '../../roles/services/roles.service';
import { RoleScope, UserStatus, UserTenantStatus } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { User } from '../entities/user.entity';
import { UserTenant } from '../entities/user-tenant.entity';
import {
  CreatePlatformUserInput,
  FetchPlatformUsersArgs,
  SetPlatformUserActiveInput,
} from '../dto/platform-users.input';
import { PlatformUsersPaginated } from '../models/platform-users';

const BCRYPT_ROUNDS = 12;

interface UserRow {
  uuid: string;
  firstname: string;
  lastname: string;
  email: string;
  phone: string | null;
  status: UserStatus;
  created_at: Date | string;
  last_login_at: Date | string | null;
}

/**
 * Personal de Nicore con acceso al console.
 *
 * Va aparte de `UsersService` porque son poblaciones distintas: aquel maneja a
 * los usuarios de una tienda —acotados por membresía— y este a los de alcance
 * `SYSTEM`, que no pertenecen a ninguna.
 */
@Injectable()
export class PlatformUsersService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly rolesService: RolesService,
  ) {}

  async findAll(args: FetchPlatformUsersArgs): Promise<PlatformUsersPaginated> {
    const { page, take, search } = args;
    const skip = (page - 1) * take;

    const params: unknown[] = [];
    const conditions: string[] = [`r.scope = 'SYSTEM'`, 'u.deleted_at IS NULL'];

    if (search) {
      params.push(`%${search}%`);
      const ph = `$${params.length}`;
      conditions.push(
        `(u.firstname ILIKE ${ph} OR u.lastname ILIKE ${ph} OR u.email ILIKE ${ph})`,
      );
    }

    const joins = `
        FROM users u
        JOIN users_tenants ut ON ut.user_id = u.id
        JOIN roles r ON r.id = ut.role_id`;
    const where = `WHERE ${conditions.join('\n         AND ')}`;

    const countRows: { total: string }[] = await this.dataSource.query(
      `SELECT COUNT(DISTINCT u.id)::bigint AS total ${joins} ${where}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);

    params.push(take, skip);
    const rows: UserRow[] = await this.dataSource.query(
      `
      SELECT DISTINCT u.uuid, u.firstname, u.lastname, u.email, u.phone,
             u.status, u.created_at, u.last_login_at
        ${joins}
        ${where}
       ORDER BY u.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}
      `,
      params,
    );

    const lastPage = Math.ceil(total / take) || 1;

    return {
      data: rows.map((r) => ({
        uuid: r.uuid,
        firstname: r.firstname,
        lastname: r.lastname,
        email: r.email,
        phone: r.phone,
        status: r.status,
        createdAt: new Date(r.created_at).toISOString(),
        lastLoginAt: r.last_login_at
          ? new Date(r.last_login_at).toISOString()
          : null,
      })),
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /**
   * Da de alta a alguien de Nicore.
   *
   * Crea el usuario y su membresía `SYSTEM` en una transacción, igual que el
   * seeder: un usuario sin membresía no puede entrar a ningún lado, así que
   * dejarlo a medias produce una cuenta inservible.
   */
  async create(
    input: CreatePlatformUserInput,
    createdByUserId: number,
  ): Promise<SuccessResponse> {
    const email = input.email.toLowerCase().trim();

    return this.dataSource.transaction(async (manager) => {
      const existing = await manager
        .getRepository(User)
        .findOne({ where: { email }, withDeleted: true });
      if (existing) {
        throw new ConflictException('El correo ya está registrado');
      }

      const role = await this.rolesService.findByCode(
        ROLE.SYSTEM,
        RoleScope.SYSTEM,
      );

      const user = await manager.getRepository(User).save(
        manager.getRepository(User).create({
          uuid: uuidv4(),
          firstname: input.firstname,
          lastname: input.lastname,
          email,
          passwordHash: await bcrypt.hash(input.password, BCRYPT_ROUNDS),
          phone: input.phone,
          status: UserStatus.ACTIVE,
        }),
      );

      await manager.getRepository(UserTenant).save(
        manager.getRepository(UserTenant).create({
          uuid: uuidv4(),
          userId: user.id,
          roleId: role.id,
          // No es dueño de ninguna tienda: es personal de plataforma.
          isOwner: false,
          status: UserTenantStatus.ACTIVE,
          joinedAt: new Date(),
          createdBy: createdByUserId,
        }),
      );

      return {
        status: 'ok',
        uuid: user.uuid,
        message: `${input.firstname} ${input.lastname} ya puede entrar al console`,
      };
    });
  }

  /**
   * Activa o desactiva una cuenta.
   *
   * `JwtStrategy` revalida al usuario en cada petición, así que desactivar
   * corta el acceso en la siguiente sin esperar a que caduque su token.
   */
  async setActive(
    input: SetPlatformUserActiveInput,
    actingUserId: number,
  ): Promise<SuccessResponse> {
    const user = await this.dataSource
      .getRepository(User)
      .findOne({ where: { uuid: input.uuid } });
    if (!user) {
      throw new NotFoundException(`Usuario ${input.uuid} no encontrado`);
    }

    // Desactivarse a uno mismo deja el console sin quien lo reactive si es el
    // único; y aunque no lo sea, es un clic que nadie quiere dar sin querer.
    if (user.id === actingUserId && !input.isActive) {
      throw new BadRequestException('No podés desactivar tu propia cuenta');
    }

    if (!input.isActive) {
      const activos: { total: string }[] = await this.dataSource.query(
        `
        SELECT COUNT(DISTINCT u.id)::bigint AS total
          FROM users u
          JOIN users_tenants ut ON ut.user_id = u.id
          JOIN roles r ON r.id = ut.role_id
         WHERE r.scope = 'SYSTEM'
           AND u.status = 'ACTIVE'
           AND u.deleted_at IS NULL
        `,
      );
      // Sin nadie activo no queda quién entre al console, y volver a habilitar
      // a alguien exigiría tocar la base a mano.
      if (Number(activos[0]?.total ?? 0) <= 1) {
        throw new BadRequestException(
          'Es la única cuenta de plataforma activa: dejaría el console sin acceso',
        );
      }
    }

    await this.dataSource.getRepository(User).update(user.id, {
      status: input.isActive ? UserStatus.ACTIVE : UserStatus.INACTIVE,
    });

    return {
      status: 'ok',
      uuid: user.uuid,
      message: input.isActive
        ? `${user.firstname} vuelve a tener acceso`
        : `${user.firstname} ya no puede entrar`,
    };
  }
}
