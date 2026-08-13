import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BranchSetting } from './entities/branch-setting.entity';
import { BusinessType } from './entities/business-type.entity';
import { DocumentSequence } from './entities/document-sequence.entity';
import { Store } from './entities/store.entity';
import { StoreBranch } from './entities/store-branch.entity';
import { StoreSetting } from './entities/store-setting.entity';
import { StoresResolver } from './resolvers/stores.resolver';
import { StoresService } from './services/stores.service';

/**
 * Módulo de tiendas: tipos de negocio, tiendas, sucursales,
 * configuraciones (tienda/sucursal) y secuencias de documentos.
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
    ]),
  ],
  providers: [StoresService, StoresResolver],
  exports: [TypeOrmModule, StoresService],
})
export class StoresModule {}
