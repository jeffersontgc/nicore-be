import { Field, Float, InputType, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/**
 * Alta de una tienda desde el console.
 *
 * Trae las tres cosas que se pactan en la visita —dueño, giro y plan— porque
 * el alta es un solo acto comercial: el vendedor está sentado con el cliente y
 * sale de ahí con la cuenta creada. Partirlo en tres pantallas obligaría a
 * dejar tiendas a medio crear si algo falla en el medio.
 *
 * Lo que **no** se pide aquí es todo lo que el dueño puede completar después
 * —sucursales adicionales, impuestos, listas de precios—: pedir una ficha
 * completa para dar de alta una pulpería sobra.
 */
@InputType()
export class CreateStoreInput {
  // ─── Dueño ────────────────────────────────────────────────────────────────

  /** Nombre del dueño. Se crea su cuenta con rol OWNER. */
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Field(() => String)
  ownerFirstname: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Field(() => String)
  ownerLastname: string;

  /** Con este correo entra al punto de venta. Único en toda la plataforma. */
  @IsNotEmpty()
  @IsEmail()
  @MaxLength(255)
  @Field(() => String)
  ownerEmail: string;

  /**
   * Contraseña inicial. La pone el vendedor delante del cliente, así que el
   * mínimo es el mismo que el del registro público y no uno más laxo.
   */
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  @Field(() => String)
  ownerPassword: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Field(() => String, { nullable: true })
  ownerPhone?: string;

  // ─── Tienda ───────────────────────────────────────────────────────────────

  /** Nombre comercial, el que ve el cliente en el ticket. */
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  @Field(() => String)
  name: string;

  /** Razón social, si factura con una distinta del nombre comercial. */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  legalName?: string;

  /** RUC o cédula con la que factura. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Field(() => String, { nullable: true })
  taxId?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Field(() => String, { nullable: true })
  phone?: string;

  @IsOptional()
  @IsString()
  @Field(() => String, { nullable: true })
  address?: string;

  /**
   * Giro del negocio. Decide qué módulos se precargan: no es un dato
   * decorativo, es la plantilla de lo que la tienda va a ver.
   */
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  businessTypeUuid: string;

  /**
   * Moneda en la que factura, ISO 4217. Por defecto `NIO`.
   *
   * Se puede elegir porque el default de la columna es `USD` —viene del
   * diagrama original— y dejarlo pasar hace que una tienda de Managua arranque
   * facturando en dólares.
   */
  @IsOptional()
  @IsString()
  @Length(3, 3)
  @Field(() => String, { nullable: true })
  currencyCode?: string;

  // ─── Cómo opera ───────────────────────────────────────────────────────────

  /**
   * Si la tienda traslada IVA.
   *
   * Se pregunta en la visita y no después porque arrancar mal se descubre
   * tarde: una tienda de cuota fija que lo tenga encendido cobra de más desde
   * el primer día. Por defecto **no** (docs/taxes.md).
   *
   * Al dueño no se le pregunta "¿es inclusivo?" sino *"¿el precio que ponés en
   * el estante es lo que paga el cliente?"*.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  taxEnabled?: boolean;

  /** Si la tienda fía. Por defecto no (docs/store-credit.md). */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  allowCreditSales?: boolean;

  /**
   * Límite de fiado que se propone al abrir la cuenta de un cliente. El dueño
   * lo cambia por cliente cuando quiera.
   */
  @IsOptional()
  @Min(0)
  @Field(() => Float, { nullable: true })
  defaultCreditLimit?: number;

  // ─── Plan ─────────────────────────────────────────────────────────────────

  /** Código del plan contratado (`TRIAL`, `BASIC`, `FULL`). */
  @IsNotEmpty()
  @IsString()
  @MaxLength(50)
  @Field(() => String)
  planCode: string;

  /**
   * Precio pactado en la visita.
   *
   * Si se omite se usa el `referencePrice` del plan. Existe porque la venta es
   * presencial y el precio se negocia: guardar solo el de lista haría que la
   * proyección de ingresos del panel mintiera.
   */
  @IsOptional()
  @IsPositive()
  @Field(() => Float, { nullable: true })
  agreedPrice?: number;

  /**
   * Días de prueba. Si se omite, se toman los del plan.
   *
   * Con `0` la suscripción arranca `ACTIVE` y el primer cargo se cobra desde
   * ya; con más, arranca en `TRIAL`.
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Field(() => Int, { nullable: true })
  trialDays?: number;

  // ─── Sucursal principal ───────────────────────────────────────────────────

  /**
   * Nombre de la sucursal principal. Por defecto, "Principal".
   *
   * Se crea siempre una: sin sucursal no hay dónde abrir caja ni a dónde
   * asignar existencias, y la tienda quedaría inservible desde el primer día.
   */
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  branchName?: string;
}
