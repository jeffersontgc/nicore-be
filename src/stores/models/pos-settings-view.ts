import { Field, ObjectType } from '@nestjs/graphql';

import { PosTemplate } from '../../utils/enums';

/**
 * Lo que el mostrador necesita saber de la configuración, y nada más.
 *
 * Va aparte de `StoreConfigView` —y **sin `StoreOwnerGuard`**— porque quien
 * está parado frente al punto de venta es un vendedor, que no puede leer la
 * configuración de la tienda ni le hacen falta sus veinte campos.
 */
@ObjectType()
export class PosSettingsView {
  /** Qué disposición del mostrador pintar. */
  @Field(() => PosTemplate)
  selectedTemplate: PosTemplate;

  /**
   * Si la tienda deja vender lo que no tiene.
   *
   * El mostrador lo necesita para saber **hasta dónde dejar subir la
   * cantidad**. Sin esto solo caben dos comportamientos, y los dos están mal:
   * no limitar nunca —y entonces el cajero arma un carrito que el servidor
   * rechaza al cobrar, con el cliente enfrente— o limitar siempre, que dejaría
   * sin vender a las tiendas que llevan la existencia floja y a propósito
   * activaron esto.
   */
  @Field()
  allowsNegativeStock: boolean;
}
