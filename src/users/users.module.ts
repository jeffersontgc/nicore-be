import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { UserSession } from './entities/user-session.entity';
import { UserInvitation } from './entities/user-invitation.entity';
import { UserTenant } from './entities/user-tenant.entity';
import { UserTenantStore } from './entities/user-tenant-store.entity';
import { UserTenantBranch } from './entities/user-tenant-branch.entity';
import { UsersService } from './services/users.service';
import { UsersResolver } from './resolvers/users.resolver';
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
    ]),
    // RolesService resuelve el rol de la membresía al crear un usuario.
    RolesModule,
  ],
  providers: [UsersService, UsersResolver],
  exports: [TypeOrmModule, UsersService],
})
export class UsersModule {}
