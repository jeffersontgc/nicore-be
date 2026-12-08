import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RolesModule } from '../roles/roles.module';
import { AuditModule } from '../audit/audit.module';
import { BusinessTypeModule } from '../subscriptions/entities/business-type-module.entity';
import { Plan } from '../subscriptions/entities/plan.entity';
import { StoreModule as StoreModuleEntity } from '../subscriptions/entities/store-module.entity';
import { StoreSubscription } from '../subscriptions/entities/store-subscription.entity';
import { User } from '../users/entities/user.entity';
import { UserTenant } from '../users/entities/user-tenant.entity';
import { BranchSetting } from './entities/branch-setting.entity';
import { BusinessType } from './entities/business-type.entity';
import { DocumentSequence } from './entities/document-sequence.entity';
import { Store } from './entities/store.entity';
import { StoreBranch } from './entities/store-branch.entity';
import { StoreSetting } from './entities/store-setting.entity';
import { PlatformStoresResolver } from './resolvers/platform-stores.resolver';
import { StoresResolver } from './resolvers/stores.resolver';
import { BranchesService } from './services/branches.service';
import { DocumentSequencesService } from './services/document-sequences.service';
import { PlatformStoresService } from './services/platform-stores.service';
import { StoreCatalogsViewsService } from './services/store-catalogs-views.service';
import { StoreConfigService } from './services/store-config.service';
import { StoreFiscalProfileService } from './services/store-fiscal-profile.service';
import { StoresService } from './services/stores.service';

/**
 * Módulo de tiendas: tipos de negocio, tiendas, sucursales,
 * configuraciones (tienda/sucursal) y secuencias de documentos.
 *
 * Las entidades de otros módulos —usuarios, planes, suscripciones— se registran
 * aquí directamente en `forFeature` en vez de importar sus módulos: con 141
 * entidades interconectadas, importarlos entre sí produce ciclos. Ver
 * `docs/architecture.md`.
 *
 * `RolesModule` sí se importa porque lo que hace falta es el servicio
 * (`findStoreRole` participa en la transacción del alta), no el repositorio.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      BusinessType,
      Store,
      StoreBranch,
      StoreSetting,
      BranchSetting,
      DocumentSequence,
      // Foráneas que usa el alta de tiendas.
      User,
      UserTenant,
      Plan,
      StoreSubscription,
      StoreModuleEntity,
      BusinessTypeModule,
    ]),
    RolesModule,
    AuditModule,
  ],
  providers: [
    StoresService,
    StoreConfigService,
    StoreFiscalProfileService,
    StoreCatalogsViewsService,
    BranchesService,
    StoresResolver,
    PlatformStoresService,
    PlatformStoresResolver,
    DocumentSequencesService,
  ],
  exports: [
    TypeOrmModule,
    StoresService,
    BranchesService,
    PlatformStoresService,
    // Punto de entrada al régimen para los módulos fiscales futuros.
    StoreFiscalProfileService,
    // Lo usa el cobro para numerar el recibo dentro de su transacción.
    DocumentSequencesService,
  ],
})
export class StoresModule {}
