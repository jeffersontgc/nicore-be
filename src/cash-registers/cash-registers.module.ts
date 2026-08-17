import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CashRegister } from './entities/cash-register.entity';
import { CashRegisterSession } from './entities/cash-register-session.entity';
import { CashMovement } from './entities/cash-movement.entity';
import { StoreBranch } from '../stores/entities/store-branch.entity';
import { CashRegistersService } from './services/cash-registers.service';
import { CashSessionsService } from './services/cash-sessions.service';
import { CashRegistersResolver } from './resolvers/cash-registers.resolver';
import { CashSessionsResolver } from './resolvers/cash-sessions.resolver';

/**
 * Módulo de cajas registradoras: cajas, turnos y movimientos de caja.
 *
 * La caja y el turno están separados en dos servicios porque son dos cosas
 * distintas: la caja es un mueble que se configura una vez, el turno es lo que
 * pasa cada día dentro de ella.
 *
 * `CashSessionsService` se exporta porque el cobro lo necesita: exige turno
 * abierto antes de vender y asienta el efectivo dentro de la transacción de la
 * venta.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      CashRegister,
      CashRegisterSession,
      CashMovement,
      // La sucursal entra solo como lectura: al crear una caja hay que resolver
      // en qué sucursal va y comprobar que sea de esta tienda.
      StoreBranch,
    ]),
  ],
  providers: [
    CashRegistersService,
    CashSessionsService,
    CashRegistersResolver,
    CashSessionsResolver,
  ],
  exports: [TypeOrmModule, CashRegistersService, CashSessionsService],
})
export class CashRegistersModule {}
