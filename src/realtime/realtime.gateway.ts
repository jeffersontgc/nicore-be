import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { ConfigType } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { Server, Socket } from 'socket.io';

import config from '../config';
import type { JwtPayload } from '../auth/strategies/jwt.strategy';

/**
 * Identidad que el gateway adjunta al socket tras validar el handshake.
 *
 * Se queda en lo que trae el token y no carga la membresía de la base como
 * hace JwtStrategy: una conexión de socket vive horas, así que cualquier dato
 * que se cargara aquí quedaría obsoleto. Las comprobaciones de acceso a una
 * tienda deben hacerse al emitir, no al conectar.
 */
interface SocketUser {
  uuid: string;
  email: string;
  tenantUuid: string;
}

/** Datos que el gateway adjunta al socket. */
interface SocketData {
  user?: SocketUser;
}

/** Socket con el usuario autenticado ya tipado. */
type AuthSocket = Socket<
  Record<string, (...args: never[]) => void>,
  Record<string, (...args: never[]) => void>,
  Record<string, (...args: never[]) => void>,
  SocketData
>;

/**
 * Gateway de tiempo real. Los clientes se autentican en el handshake con el
 * mismo access token JWT de la API y se suscriben a "salas" por tienda o
 * sucursal para recibir eventos de ventas, inventario, caja, etc.
 *
 * Convención de salas:
 *   store:<storeUuid>          — eventos de toda la tienda
 *   branch:<storeBranchUuid>   — eventos de una sucursal
 *   user:<userUuid>            — notificaciones personales
 */
@WebSocketGateway({
  cors: { origin: '*' },
  namespace: 'realtime',
})
export class RealtimeGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwtService: JwtService,
    @Inject(config.KEY)
    private readonly configService: ConfigType<typeof config>,
  ) {}

  /** Valida el token del handshake; si no es válido, corta la conexión. */
  handleConnection(socket: AuthSocket): void {
    const token =
      (socket.handshake.auth?.token as string | undefined) ??
      socket.handshake.headers.authorization?.replace('Bearer ', '');

    if (!token) {
      socket.disconnect(true);
      return;
    }

    try {
      const payload = this.jwtService.verify<JwtPayload>(token, {
        secret: this.configService.jwt.secret,
      });
      socket.data.user = {
        uuid: payload.sub,
        email: payload.email,
        tenantUuid: payload.tid,
      };
      void socket.join(`user:${payload.sub}`);
      this.logger.debug(`Cliente conectado: ${payload.email}`);
    } catch {
      socket.disconnect(true);
    }
  }

  handleDisconnect(socket: AuthSocket): void {
    this.logger.debug(
      `Cliente desconectado: ${socket.data?.user?.email ?? socket.id}`,
    );
  }

  /** Suscribe el socket a los eventos de una tienda. */
  @SubscribeMessage('join_store')
  joinStore(
    @ConnectedSocket() socket: Socket,
    @MessageBody() storeUuid: string,
  ) {
    void socket.join(`store:${storeUuid}`);
    return { event: 'joined', room: `store:${storeUuid}` };
  }

  /** Suscribe el socket a los eventos de una sucursal. */
  @SubscribeMessage('join_branch')
  joinBranch(
    @ConnectedSocket() socket: Socket,
    @MessageBody() branchUuid: string,
  ) {
    void socket.join(`branch:${branchUuid}`);
    return { event: 'joined', room: `branch:${branchUuid}` };
  }

  @SubscribeMessage('leave_room')
  leaveRoom(@ConnectedSocket() socket: Socket, @MessageBody() room: string) {
    void socket.leave(room);
    return { event: 'left', room };
  }

  // ─── API para el resto de la aplicación ─────────────────────────────────────

  /** Emite un evento a todos los sockets de una sala. */
  emitToRoom(room: string, event: string, payload: unknown): void {
    this.server.to(room).emit(event, payload);
  }

  /** Emite un evento a un usuario concreto (todas sus pestañas/dispositivos). */
  emitToUser(userUuid: string, event: string, payload: unknown): void {
    this.emitToRoom(`user:${userUuid}`, event, payload);
  }
}
