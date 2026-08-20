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
import { ProductVariant } from '../products/entities/product-variant.entity';
import { StoresModule } from '../stores/stores.module';
import { InventoryResolver } from './resolvers/inventory.resolver';
import { InventoryViewsResolver } from './resolvers/inventory-views.resolver';
import { InventoryPostingService } from './services/inventory-posting.service';
import { InventoryService } from './services/inventory.service';
import { InventoryViewsService } from './services/inventory-views.service';
import { InventoryWriteService } from './services/inventory-write.service';

/**
 * Módulo de inventario: lotes, seriales, saldos, movimientos (kardex),
 * ajustes, traslados entre sucursales, conteos físicos y reservas.
 *
 * Tres servicios y no uno, porque hacen tres cosas distintas:
 * `InventoryService` y `InventoryViewsService` leen —el segundo con las
 * consultas planas de las pantallas—, `InventoryWriteService` conoce los
 * documentos y sus estados, y `InventoryPostingService` es el único que mueve
 * saldos. Mezclarlos produce el servicio donde una consulta de listado convive
 * con la transacción que corrige el estante.
 *
 * `StoresModule` entra por la numeración: los ajustes y los traslados llevan
 * número correlativo, y esa secuencia ya existe y está resuelta contra la
 * condición de carrera.
 */
@Module({
  imports: [
    StoresModule,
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
      // La variante entra solo como lectura: al armar un ajuste o un traslado
      // hay que resolver qué se mueve y comprobar que sea de esta tienda.
      ProductVariant,
    ]),
  ],
  providers: [
    InventoryService,
    InventoryViewsService,
    InventoryWriteService,
    InventoryPostingService,
    InventoryResolver,
    InventoryViewsResolver,
  ],
  // `InventoryPostingService` sale del módulo porque la venta, la compra y el
  // ajuste tienen que mover existencias dentro de **su** transacción.
  exports: [TypeOrmModule, InventoryService, InventoryPostingService],
})
export class InventoryModule {}
