import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppService, HealthReport } from './app.service';

@ApiTags('Salud')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({ summary: 'Verificación rápida de que el servicio responde' })
  getHello(): string {
    return this.appService.getHello();
  }

  /**
   * Endpoint de salud para orquestadores (Docker healthcheck, Kubernetes).
   * Verifica la conectividad real con la base de datos.
   */
  @Get('health')
  @ApiOperation({ summary: 'Estado del servicio y sus dependencias' })
  health(): Promise<HealthReport> {
    return this.appService.checkHealth();
  }
}
