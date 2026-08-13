import { Global, Module } from '@nestjs/common';
import { TenantAccessService } from './tenant-access.service';
import { TenantGuard } from './tenant.guard';

/**
 * Global porque el aislamiento por tienda lo necesitan todos los módulos de
 * negocio: obligar a importarlo en cada uno solo añade una forma más de
 * olvidarlo.
 */
@Global()
@Module({
  providers: [TenantAccessService, TenantGuard],
  exports: [TenantAccessService, TenantGuard],
})
export class TenantModule {}
