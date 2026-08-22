import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditModule } from '../audit/audit.module';
import { StoreBranding } from './entities/store-branding.entity';
import { StoreBrandingResolver } from './resolvers/store-branding.resolver';
import { StoreBrandingService } from './services/store-branding.service';

/**
 * Personalización: los colores y la tipografía de la tienda.
 *
 * Módulo propio y no un rincón de `stores` porque es una responsabilidad
 * distinta —apariencia, no operación— y porque lo consulta **cada pantalla en
 * cada carga**: conviene que esa lectura toque una tabla suya y pequeña, sin
 * arrastrar sucursales, suscripciones ni secuencias de documentos.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([StoreBranding]),
    // Cambiar la marca de la tienda deja rastro.
    AuditModule,
  ],
  providers: [StoreBrandingService, StoreBrandingResolver],
  exports: [StoreBrandingService],
})
export class BrandingModule {}
