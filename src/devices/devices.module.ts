import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditModule } from '../audit/audit.module';
import { DeviceModel } from './entities/device-model.entity';
import { DeviceReport } from './entities/device-report.entity';
import { StoreDevice } from './entities/store-device.entity';
import { DeviceAdminResolver } from './resolvers/device-admin.resolver';
import { DevicesResolver } from './resolvers/devices.resolver';
import { DevicesService } from './services/devices.service';

/**
 * Los aparatos del mostrador.
 *
 * Dos resolvers sobre un solo servicio: el de la tienda y el de la plataforma.
 * Van separados porque sus guardas son distintas —uno es de inquilino, el otro
 * de súper administrador— y mezclarlos en una clase obligaría a poner la guarda
 * método a método, que es justo donde se olvida.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([DeviceModel, StoreDevice, DeviceReport]),
    AuditModule,
  ],
  providers: [DevicesService, DevicesResolver, DeviceAdminResolver],
  exports: [DevicesService],
})
export class DevicesModule {}
