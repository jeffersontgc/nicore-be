import { Module } from '@nestjs/common';

import { ConsoleDashboardResolver } from './resolvers/console-dashboard.resolver';
import { ConsoleDashboardService } from './services/console-dashboard.service';

/**
 * Consultas de panel para el console y para la tienda.
 *
 * **No tiene entidades ni `forFeature`.** Son agregaciones sobre tablas de
 * otros módulos, resueltas con SQL directo contra el `DataSource`: un
 * `GROUP BY` con varios `FILTER` es legible en SQL e ilegible armado con el
 * query builder.
 *
 * Registrar aquí las entidades ajenas solo para leerlas crearía la ilusión de
 * que este módulo las gobierna. No las gobierna: solo las mira.
 */
@Module({
  providers: [ConsoleDashboardService, ConsoleDashboardResolver],
  exports: [ConsoleDashboardService],
})
export class DashboardsModule {}
