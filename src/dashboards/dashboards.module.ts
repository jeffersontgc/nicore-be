import { Module } from '@nestjs/common';

import { ConsoleDashboardResolver } from './resolvers/console-dashboard.resolver';
import { ConsoleDashboardService } from './services/console-dashboard.service';
import { StoreReportsResolver } from './resolvers/store-reports.resolver';
import { StoreReportsService } from './services/store-reports.service';

/**
 * Consultas de panel para el console y de reportes para la tienda.
 *
 * **No tiene entidades ni `forFeature`.** Son agregaciones sobre tablas de
 * otros módulos, resueltas con SQL directo contra el `DataSource`: un
 * `GROUP BY` con varios `FILTER` es legible en SQL e ilegible armado con el
 * query builder.
 *
 * Registrar aquí las entidades ajenas solo para leerlas crearía la ilusión de
 * que este módulo las gobierna. No las gobierna: solo las mira.
 *
 * Los dos lados comparten módulo pero **no comparten nada más**: el del console
 * mira la plataforma y va detrás de `PlatformAdminGuard`; el de la tienda mira
 * un negocio, va acotado por `TenantScope` y agrupa las fechas en la zona de la
 * tienda, no en la de Nicore. Ver docs/dashboards.md.
 */
@Module({
  providers: [
    ConsoleDashboardService,
    ConsoleDashboardResolver,
    StoreReportsService,
    StoreReportsResolver,
  ],
  exports: [ConsoleDashboardService, StoreReportsService],
})
export class DashboardsModule {}
