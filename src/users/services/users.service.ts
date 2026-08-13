import {
  Injectable,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, ILike, FindOptionsWhere } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

import { User } from '../entities/user.entity';
import { UserTenant } from '../entities/user-tenant.entity';
import { FetchUsersArgs } from '../dto/fetch-users.args';
import { CreateUserInput } from '../dto/create-user.input';
import { UpdateMyProfileInput } from '../dto/update-my-profile.input';
import { SuccessResponse } from '../../utils/models/success';
import { RolesService } from '../../roles/services/roles.service';
import { UserStatus, UserTenantStatus, RoleScope } from '../../utils/enums';

/** Coste de bcrypt. 12 rondas es el mínimo recomendado hoy. */
const BCRYPT_ROUNDS = 12;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(UserTenant)
    private readonly userTenantRepo: Repository<UserTenant>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly rolesService: RolesService,
  ) {}

  // ─── Creación ───────────────────────────────────────────────────────────────

  /**
   * Crea un usuario junto con su membresía (`users_tenants`).
   *
   * Ambos se guardan en una sola transacción: un usuario sin membresía no puede
   * acceder a ninguna tienda, así que dejarlo a medias produciría una cuenta
   * inutilizable.
   */
  async create(input: CreateUserInput): Promise<User> {
    const email = input.email.toLowerCase();

    const existing = await this.userRepo.findOne({
      where: { email },
      withDeleted: true,
    });
    if (existing) throw new ConflictException('El correo ya está registrado');

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

    return this.dataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const tenantRepo = manager.getRepository(UserTenant);

      const user = await userRepo.save(
        userRepo.create({
          uuid: uuidv4(),
          firstname: input.firstname,
          lastname: input.lastname,
          email,
          phone: input.phone,
          passwordHash,
          status: UserStatus.ACTIVE,
        }),
      );

      const role = input.roleCode
        ? await this.rolesService.findByCode(input.roleCode, RoleScope.STORE)
        : await this.rolesService.resolveOwnerRole(manager);

      await tenantRepo.save(
        tenantRepo.create({
          uuid: uuidv4(),
          userId: user.id,
          roleId: role.id,
          status: UserTenantStatus.ACTIVE,
          isOwner: !input.roleCode,
          joinedAt: new Date(),
          createdBy: user.id,
        }),
      );

      return user;
    });
  }

  // ─── Consultas ──────────────────────────────────────────────────────────────

  /** Listado paginado de usuarios con búsqueda por nombre/email. */
  async findAll(args: FetchUsersArgs) {
    const { page, take, search, status } = args;
    const skip = (page - 1) * take;

    const base: FindOptionsWhere<User> = status ? { status } : {};
    const where: FindOptionsWhere<User>[] | FindOptionsWhere<User> = search
      ? [
          { ...base, firstname: ILike(`%${search}%`) },
          { ...base, lastname: ILike(`%${search}%`) },
          { ...base, email: ILike(`%${search}%`) },
        ]
      : base;

    const [data, total] = await this.userRepo.findAndCount({
      where,
      skip,
      take,
      order: { createdAt: 'DESC' },
    });

    const lastPage = Math.ceil(total / take);
    return {
      data,
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /** Busca un usuario por uuid. */
  async findOne(uuid: string): Promise<User> {
    const user = await this.userRepo.findOne({ where: { uuid } });
    if (!user) throw new NotFoundException(`Usuario ${uuid} no encontrado`);
    return user;
  }

  /** Busca un usuario por email (incluye passwordHash para el flujo de auth). */
  findByEmail(email: string): Promise<User | null> {
    return this.userRepo.findOne({ where: { email: email.toLowerCase() } });
  }

  /** Membresías (tenants) del usuario con su rol. */
  findTenantsByUser(userId: number): Promise<UserTenant[]> {
    return this.userTenantRepo.find({
      where: { userId },
      relations: { role: true },
      order: { createdAt: 'ASC' },
    });
  }

  // ─── Mutaciones ─────────────────────────────────────────────────────────────

  /** Actualiza el perfil del usuario autenticado. */
  async updateMyProfile(
    uuid: string,
    input: UpdateMyProfileInput,
  ): Promise<SuccessResponse> {
    const user = await this.findOne(uuid);
    Object.assign(user, input);
    await this.userRepo.save(user);
    return { status: 'ok', uuid, message: 'Perfil actualizado' };
  }
}
