import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { RealtimeGateway } from './realtime.gateway';

/**
 * Capa de tiempo real (socket.io). Se importa JwtModule para poder validar el
 * token en el handshake sin depender del ciclo de vida de AuthModule.
 */
@Module({
  imports: [JwtModule],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
