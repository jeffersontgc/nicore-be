import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Role } from './entities/role.entity';
import { Permission } from './entities/permission.entity';
import { RolePermission } from './entities/role-permission.entity';
import { RolesService } from './services/roles.service';
import { RolesResolver } from './resolvers/roles.resolver';

@Module({
  imports: [TypeOrmModule.forFeature([Role, Permission, RolePermission])],
  providers: [RolesService, RolesResolver],
  exports: [TypeOrmModule, RolesService],
})
export class RolesModule {}
