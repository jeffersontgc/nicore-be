import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InventoryAdjustment } from './entities/inventory-adjustment.entity';
import { InventoryAdjustmentItem } from './entities/inventory-adjustment-item.entity';
import { InventoryBalance } from './entities/inventory-balance.entity';
import { InventoryCount } from './entities/inventory-count.entity';
import { InventoryCountItem } from './entities/inventory-count-item.entity';
import { InventoryLot } from './entities/inventory-lot.entity';
import { InventoryMovement } from './entities/inventory-movement.entity';
import { InventoryReservation } from './entities/inventory-reservation.entity';
import { InventorySerial } from './entities/inventory-serial.entity';
import { StockTransfer } from './entities/stock-transfer.entity';
import { StockTransferItem } from './entities/stock-transfer-item.entity';
import { InventoryResolver } from './resolvers/inventory.resolver';
import { InventoryPostingService } from './services/inventory-posting.service';
import { InventoryService } from './services/inventory.service';

/**
 * Módulo de inventario: lotes, seriales, saldos, movimientos (kardex),
 * ajustes, traslados entre sucursales, conteos físicos y reservas.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      InventoryLot,
      InventorySerial,
      InventoryBalance,
      InventoryMovement,
      InventoryAdjustment,
      InventoryAdjustmentItem,
      StockTransfer,
      StockTransferItem,
      InventoryCount,
      InventoryCountItem,
      InventoryReservation,
    ]),
  ],
  providers: [InventoryService, InventoryPostingService, InventoryResolver],
  // `InventoryPostingService` sale del módulo porque la venta, la compra y el
  // ajuste tienen que mover existencias dentro de **su** transacción.
  exports: [TypeOrmModule, InventoryService, InventoryPostingService],
})
export class InventoryModule {}
