import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CashRegister } from './entities/cash-register.entity';
import { CashRegisterSession } from './entities/cash-register-session.entity';
import { CashMovement } from './entities/cash-movement.entity';
import { CashRegistersService } from './services/cash-registers.service';
import { CashRegistersResolver } from './resolvers/cash-registers.resolver';

/** Módulo de cajas registradoras: cajas, sesiones y movimientos de caja. */
@Module({
  imports: [
    TypeOrmModule.forFeature([CashRegister, CashRegisterSession, CashMovement]),
  ],
  providers: [CashRegistersService, CashRegistersResolver],
  exports: [TypeOrmModule, CashRegistersService],
})
export class CashRegistersModule {}
