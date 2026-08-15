import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, ILike, FindOptionsWhere } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

import { User } from '../entities/user.entity';
import { UserTenant } from '../entities/user-tenant.entity';
import { UserTenantStore } from '../entities/user-tenant-store.entity';
import { UserTenantBranch } from '../entities/user-tenant-branch.entity';
import { Employee } from '../../employees/entities/employee.entity';
import { EmployeeUser } from '../../employees/entities/employee-user.entity';
import { EmployeeBranch } from '../../employees/entities/employee-branch.entity';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { FetchUsersArgs } from '../dto/fetch-users.args';
import { CreateUserInput } from '../dto/create-user.input';
import { CreateSellerInput } from '../dto/create-seller.input';
import { UpdateMyProfileInput } from '../dto/update-my-profile.input';
import { SuccessResponse } from '../../utils/models/success';
import { RolesService, ROLE } from '../../roles/services/roles.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { UserStatus, UserTenantStatus } from '../../utils/enums';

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

      const role = await this.rolesService.findStoreRole(
        manager,
        input.roleCode ?? ROLE.OWNER,
      );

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

  /**
   * Alta de un vendedor por parte del dueño de la tienda.
   *
   * Crea de golpe las cinco piezas que hacen falta para que pueda trabajar:
   *
   *   users              la cuenta de acceso
   *   users_tenants      su rol dentro de la cuenta (SELLER)
   *   employees          su ficha de empleado
   *   employee_users     el puente entre la cuenta y la ficha
   *   employee_branches  la sucursal donde trabaja
   *
   * Todo en una transacción, y el empleado no es opcional: `sale_sellers`,
   * `commission_entries` y `employee_commission_plans` apuntan a `Employee`,
   * no a `User`. Un vendedor creado solo como usuario podría entrar y vender,
   * pero no podría figurar como vendedor de la venta ni cobrar comisión — un
   * fallo que solo aparecería al cerrar la primera venta.
   */
  async createSeller(
    input: CreateSellerInput,
    scope: TenantScope,
    createdByUserId: number,
  ): Promise<SuccessResponse> {
    const email = input.email.toLowerCase();

    const existing = await this.userRepo.findOne({
      where: { email },
      withDeleted: true,
    });
    if (existing) throw new ConflictException('El correo ya está registrado');

    const storeId = scope.requestedStoreId ?? scope.storeIds[0];
    if (!storeId) {
      throw new BadRequestException(
        'No hay una tienda a la que asignar el vendedor',
      );
    }

    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

    return this.dataSource.transaction(async (manager) => {
      const role = await this.rolesService.findStoreRole(manager, ROLE.SELLER);

      const user = await manager.getRepository(User).save(
        manager.getRepository(User).create({
          uuid: uuidv4(),
          firstname: input.firstname,
          lastname: input.lastname,
          email,
          phone: input.phone,
          identityDocument: input.identityDocument,
          passwordHash,
          status: UserStatus.ACTIVE,
        }),
      );

      const tenant = await manager.getRepository(UserTenant).save(
        manager.getRepository(UserTenant).create({
          uuid: uuidv4(),
          userId: user.id,
          roleId: role.id,
          status: UserTenantStatus.ACTIVE,
          isOwner: false,
          joinedAt: new Date(),
          createdBy: createdByUserId,
        }),
      );

      // Acceso acotado a la tienda donde trabaja, no a todas las del dueño.
      await manager.getRepository(UserTenantStore).save(
        manager.getRepository(UserTenantStore).create({
          userTenantId: tenant.id,
          storeId,
          isDefault: true,
        }),
      );

      const employee = await manager.getRepository(Employee).save(
        manager.getRepository(Employee).create({
          uuid: uuidv4(),
          storeId,
          employeeCode: input.employeeCode,
          identityDocument: input.identityDocument,
          firstname: input.firstname,
          lastname: input.lastname,
          email,
          phone: input.phone,
          hireDate: new Date().toISOString().slice(0, 10),
          status: 'ACTIVE',
        }),
      );

      await manager.getRepository(EmployeeUser).save(
        manager.getRepository(EmployeeUser).create({
          employeeId: employee.id,
          userId: user.id,
        }),
      );

      if (input.storeBranchUuid) {
        const branch = await manager
          .getRepository(StoreBranch)
          .findOne({ where: { uuid: input.storeBranchUuid, storeId } });

        if (!branch) {
          throw new NotFoundException(
            `Sucursal ${input.storeBranchUuid} no encontrada en esta tienda`,
          );
        }

        await manager.getRepository(EmployeeBranch).save(
          manager.getRepository(EmployeeBranch).create({
            employeeId: employee.id,
            storeBranchId: branch.id,
            isPrimary: true,
            startDate: new Date().toISOString().slice(0, 10),
          }),
        );

        await manager.getRepository(UserTenantBranch).save(
          manager.getRepository(UserTenantBranch).create({
            userTenantId: tenant.id,
            storeBranchId: branch.id,
          }),
        );
      }

      return {
        status: 'ok',
        uuid: user.uuid,
        message: 'Vendedor creado con su ficha de empleado',
      };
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
