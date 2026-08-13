import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Delivery } from './entities/delivery.entity';
import { DeliveryAddress } from './entities/delivery-address.entity';
import { DeliveryItem } from './entities/delivery-item.entity';
import { DeliveryStatusHistory } from './entities/delivery-status-history.entity';
import { DeliveriesResolver } from './resolvers/deliveries.resolver';
import { DeliveriesService } from './services/deliveries.service';

/**
 * Módulo de entregas: despachos de ventas y órdenes de venta, sus artículos,
 * direcciones de entrega e historial de estados.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Delivery,
      DeliveryItem,
      DeliveryStatusHistory,
      DeliveryAddress,
    ]),
  ],
  providers: [DeliveriesService, DeliveriesResolver],
  exports: [TypeOrmModule, DeliveriesService],
})
export class DeliveriesModule {}
