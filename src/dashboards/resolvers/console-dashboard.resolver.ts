import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';

import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { PlatformAdminGuard } from '../../auth/guards/platform-admin.guard';
import {
  ConsoleCollectionsArgs,
  ConsoleGrowthArgs,
  TrialsEndingArgs,
} from '../dto/console-dashboard.args';
import {
  ConsoleCollections,
  ConsoleGrowth,
  ConsoleOverview,
  ConsolePortfolio,
  TrialEndingRow,
} from '../models/console-dashboard';
import { ConsoleDashboardService } from '../services/console-dashboard.service';

/**
 * Panel del console. Solo personal de plataforma.
 *
 * Está partido en una portada corta y varias sub-páginas en lugar de una
 * consulta gigante: abrir el panel no tiene por qué traer doce meses de
 * histórico, y cada sección se pide cuando se abre.
 */
@Resolver()
@UseGuards(GqlAuthGuard, PlatformAdminGuard)
export class ConsoleDashboardResolver {
  constructor(private readonly service: ConsoleDashboardService) {}

  /** Portada: cartera, cobranza del mes, mora y trials, de un vistazo. */
  @Query(() => ConsoleOverview, { name: 'consoleOverview' })
  overview(): Promise<ConsoleOverview> {
    return this.service.overview();
  }

  /** Cartera: la misma población cortada por plan, estado y giro. */
  @Query(() => ConsolePortfolio, { name: 'consolePortfolio' })
  portfolio(): Promise<ConsolePortfolio> {
    return this.service.portfolio();
  }

  /** Cobranza de un rango. Sin fechas, el mes en curso. */
  @Query(() => ConsoleCollections, { name: 'consoleCollections' })
  collections(
    @Args() args: ConsoleCollectionsArgs,
  ): Promise<ConsoleCollections> {
    return this.service.collections(args);
  }

  /** Evolución mensual: altas, bajas, emitido y cobrado. */
  @Query(() => ConsoleGrowth, { name: 'consoleGrowth' })
  growth(@Args() args: ConsoleGrowthArgs): Promise<ConsoleGrowth> {
    return this.service.growth(args);
  }

  /** Trials que vencen dentro de la ventana: a quién hay que llamar. */
  @Query(() => [TrialEndingRow], { name: 'consoleTrialsEnding' })
  trialsEnding(@Args() args: TrialsEndingArgs): Promise<TrialEndingRow[]> {
    return this.service.trialsEnding(args);
  }
}
