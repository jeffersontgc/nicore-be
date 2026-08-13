import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface HealthReport {
  status: 'ok';
  uptime: number;
  database: 'up';
}

@Injectable()
export class AppService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  getHello(): string {
    return 'MyStore System API';
  }

  /** Comprueba que la conexión a PostgreSQL responde. */
  async checkHealth(): Promise<HealthReport> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException('La base de datos no responde');
    }

    return {
      status: 'ok',
      uptime: Math.floor(process.uptime()),
      database: 'up',
    };
  }
}
