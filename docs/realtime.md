# ⚡ Tiempo real (WebSockets)

`src/realtime/realtime.gateway.ts` expone un gateway socket.io en el namespace **`/realtime`**.

## Conexión

El cliente se autentica en el handshake con el **mismo access token JWT** de la API:

```ts
import { io } from 'socket.io-client';

const socket = io('http://localhost:3000/realtime', {
  auth: { token: accessToken },   // también se acepta el header Authorization: Bearer …
});
```

Si el token falta o no es válido, el servidor cierra la conexión inmediatamente (`disconnect(true)`). Al conectar correctamente, el socket se une automáticamente a su sala personal `user:<uuid>`.

Como el access token dura 15 minutos, el cliente debe reconectar con un token fresco tras cada rotación.

## Salas

| Sala | Contenido |
|---|---|
| `user:<userUuid>` | Notificaciones personales. Automática al conectar |
| `store:<storeUuid>` | Eventos de toda la tienda |
| `branch:<storeBranchUuid>` | Eventos de una sucursal (ventas de caja, movimientos de inventario) |

```ts
socket.emit('join_store', storeUuid);
socket.emit('join_branch', branchUuid);
socket.emit('leave_room', `branch:${branchUuid}`);
```

## Emitir desde el servidor

Inyecta `RealtimeGateway` (exportado por `RealtimeModule`) en cualquier servicio:

```ts
constructor(private readonly realtime: RealtimeGateway) {}

// ...
this.realtime.emitToRoom(`branch:${branchUuid}`, 'sale.created', { uuid, total });
this.realtime.emitToUser(userUuid, 'notification.new', payload);
```

## Convención de eventos

Nombres en formato `<dominio>.<acción>`, en pasado: `sale.created`, `inventory.updated`, `cash_session.closed`, `notification.new`. La misma convención que usan los eventos internos de `EventEmitter2`, de modo que un listener puede reenviar un evento de dominio al canal de tiempo real sin traducir nombres.

## Estado

El gateway está operativo (autenticación, salas y emisión). **Todavía ningún módulo emite eventos** — se conectarán conforme se implemente la lógica de negocio, previsiblemente desde listeners de `EventEmitter2` para no acoplar los servicios al transporte.
