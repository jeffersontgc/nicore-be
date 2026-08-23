import { Module } from '@nestjs/common';

import { SearchResolver } from './resolvers/search.resolver';
import { SearchService } from './services/search.service';

/**
 * La búsqueda global.
 *
 * No registra entidades: consulta once tablas de otros módulos con SQL en
 * crudo. Importar sus repositorios solo para leerlas ataría este módulo a todos
 * los demás sin ganar nada, y el SQL no pasa por el ORM de todas formas.
 */
@Module({
  providers: [SearchService, SearchResolver],
  exports: [SearchService],
})
export class SearchModule {}
