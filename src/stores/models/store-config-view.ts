import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

import { PosTemplate, StoreStatus } from '../../utils/enums';

/**
 * La configuración de la tienda tal como la ve su dueño.
 *
 * Un solo objeto plano y no la entidad con sus relaciones: la pantalla enseña en
 * la misma página datos de `stores`, de `store_settings` y los nombres de tres
 * catálogos, y pedirlos por separado obligaría a la pantalla a coserlos —y a
 * decidir qué hacer cuando una de las tres consultas falla—.
 *
 * Va marcado qué se puede cambiar desde aquí y qué no. Lo que **reinterpreta el
 * pasado** no se toca desde la tienda: cambiar la zona horaria reagrupa por día
 * todos los informes ya cerrados, y apagar el impuesto cambia cómo se leen
 * totales ya cobrados. Eso lo ajusta Nicore, que es quien puede avisar antes.
 */
@ObjectType()
export class StoreConfigView {
  @Field(() => String) uuid: string;

  // ─── Lo que el dueño edita ────────────────────────────────────────────────

  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) legalName?: string;
  /** El RUC, o la cédula si factura como persona. */
  @Field(() => String, { nullable: true }) taxId?: string;
  @Field(() => String, { nullable: true }) email?: string;
  @Field(() => String, { nullable: true }) phone?: string;
  @Field(() => String, { nullable: true }) address?: string;

  // ─── Lo que ajusta Nicore ─────────────────────────────────────────────────

  @Field(() => String) currencyCode: string;
  @Field(() => String) timezone: string;
  @Field(() => String, { nullable: true }) fiscalCountryCode?: string;
  /** Si la tienda cobra impuesto. Ver taxes.md. */
  @Field(() => Boolean) taxEnabled: boolean;
  @Field(() => String) businessTypeName: string;
  @Field(() => StoreStatus) status: StoreStatus;
  @Field(() => Date) createdAt: Date;

  // ─── Operación: esto sí lo decide el dueño ────────────────────────────────

  @Field(() => Boolean) allowNegativeStock: boolean;
  @Field(() => Boolean) allowCreditSales: boolean;
  @Field(() => Float) defaultCreditLimit: number;
  @Field(() => Boolean) cashSessionPerUser: boolean;
  @Field(() => Boolean) commissionEnabled: boolean;

  /** La disposición elegida para el punto de venta. */
  @Field(() => PosTemplate) selectedTemplate: PosTemplate;

  // ─── Los valores por defecto, para poder verlos ───────────────────────────

  @Field(() => String, { nullable: true }) defaultPriceListName?: string;
  @Field(() => String, { nullable: true }) defaultTaxName?: string;
  @Field(() => String, { nullable: true }) defaultPaymentMethodName?: string;

  // ─── Cuánta historia hay detrás ───────────────────────────────────────────
  //
  // No es decoración: es lo que justifica que algunos ajustes estén cerrados. Un
  // "esto ya no se puede cambiar" sin decir cuántas ventas hay detrás se lee
  // como un capricho de la aplicación.

  @Field(() => Int) salesCount: number;
  @Field(() => Int) branchCount: number;
  @Field(() => Int) userCount: number;
}
