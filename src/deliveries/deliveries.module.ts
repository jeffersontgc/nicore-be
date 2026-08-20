import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersModule } from '../customers/customers.module';
import { StoresModule } from '../stores/stores.module';
import { Delivery } from './entities/delivery.entity';
import { DeliveryAddress } from './entities/delivery-address.entity';
import { DeliveryItem } from './entities/delivery-item.entity';
import { DeliveryStatusHistory } from './entities/delivery-status-history.entity';
import { DeliveriesResolver } from './resolvers/deliveries.resolver';
import { DeliveryViewsResolver } from './resolvers/delivery-views.resolver';
import { DeliveriesService } from './services/deliveries.service';
import { DeliveriesWriteService } from './services/deliveries-write.service';
import { DeliveryViewsService } from './services/delivery-views.service';

/**
 * Módulo de entregas: despachos de ventas, sus artículos, la dirección y el
 * recorrido de estados.
 *
 * Tres servicios: `DeliveriesService` lee por entidad, `DeliveriesWriteService`
 * maneja el recorrido y `DeliveryViewsService` arma las pantallas. El recorrido
 * en sí —qué paso es legal desde dónde— vive en `services/delivery-flow.ts`,
 * suelto, porque lo consultan los dos lados: la mutación que mueve el estado y
 * la ficha, que le enseña al usuario los botones que de verdad va a funcionar.
 *
 * Importa dos módulos, y son las dos únicas cosas que una entrega toca fuera de
 * sí misma: la numeración de documentos y **el fiado del cliente**, porque el
 * cobro contra entrega es un abono. El inventario no aparece a propósito: la
 * mercadería salió del almacén al venderse, y descontarla otra vez al
 * despacharla dejaría la existencia en negativo una vez por reparto.
 */
@Module({
  imports: [
    StoresModule,
    CustomersModule,
    TypeOrmModule.forFeature([
      Delivery,
      DeliveryItem,
      DeliveryStatusHistory,
      DeliveryAddress,
    ]),
  ],
  providers: [
    DeliveriesService,
    DeliveriesWriteService,
    DeliveryViewsService,
    DeliveriesResolver,
    DeliveryViewsResolver,
  ],
  exports: [TypeOrmModule, DeliveriesService],
})
export class DeliveriesModule {}
