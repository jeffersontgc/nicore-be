import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { UserSession } from './entities/user-session.entity';
import { UserInvitation } from './entities/user-invitation.entity';
import { UserTenant } from './entities/user-tenant.entity';
import { UserTenantStore } from './entities/user-tenant-store.entity';
import { UserTenantBranch } from './entities/user-tenant-branch.entity';
import { Employee } from '../employees/entities/employee.entity';
import { EmployeeUser } from '../employees/entities/employee-user.entity';
import { EmployeeBranch } from '../employees/entities/employee-branch.entity';
import { StoreBranch } from '../stores/entities/store-branch.entity';
import { UsersService } from './services/users.service';
import { PlatformUsersService } from './services/platform-users.service';
import { PlatformUsersResolver } from './resolvers/platform-users.resolver';
import { UsersResolver } from './resolvers/users.resolver';
import { StoreAccessService } from './services/store-access.service';
import { StoreUsersViewsService } from './services/store-users-views.service';
import { AuditModule } from '../audit/audit.module';
import { RolesModule } from '../roles/roles.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      UserSession,
      UserInvitation,
      UserTenant,
      UserTenantStore,
      UserTenantBranch,
      // Foráneas: el alta de un vendedor crea también su ficha de empleado.
      Employee,
      EmployeeUser,
      EmployeeBranch,
      StoreBranch,
    ]),
    // RolesService resuelve el rol de la membresía al crear un usuario.
    RolesModule,
    // Dar y quitar el acceso a la tienda queda registrado.
    AuditModule,
  ],
  providers: [
    UsersService,
    UsersResolver,
    StoreUsersViewsService,
    StoreAccessService,
    PlatformUsersService,
    PlatformUsersResolver,
  ],
  exports: [TypeOrmModule, UsersService, PlatformUsersService],
})
export class UsersModule {}
