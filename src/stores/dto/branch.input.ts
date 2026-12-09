import { Field, InputType } from '@nestjs/graphql';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

/**
 * El código identifica la sucursal en documentos y secuencias, así que se
 * restringe a lo que se puede teclear y leer en un ticket: letras, números y
 * guiones. Se guarda en mayúsculas.
 */
const CODE_PATTERN = /^[A-Za-z0-9-]+$/;
const ISO_DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

@InputType()
export class CreateBranchInput {
  @ApiProperty({ description: 'UUID de la tienda a la que pertenece' })
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @ApiProperty({ description: 'Nombre visible', example: 'Sucursal Mercado' })
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  @Field(() => String)
  name: string;

  @ApiProperty({
    description: 'Código corto, único dentro de la tienda',
    example: 'MERC',
  })
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @Matches(CODE_PATTERN, {
    message: 'El código solo admite letras, números y guiones',
  })
  @Field(() => String)
  code: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Field(() => String, { nullable: true })
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Field(() => String, { nullable: true })
  phone?: string;
}

@InputType()
export class UpdateBranchInput {
  @ApiProperty({ description: 'UUID de la sucursal' })
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  uuid: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  @Matches(CODE_PATTERN, {
    message: 'El código solo admite letras, números y guiones',
  })
  @Field(() => String, { nullable: true })
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Field(() => String, { nullable: true })
  address?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Field(() => String, { nullable: true })
  phone?: string;

  @ApiPropertyOptional({
    description: 'Serie de facturación. Vacío la quita (solo si no emitió).',
    example: 'A',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  @Field(() => String, { nullable: true })
  invoiceSeries?: string;

  @ApiPropertyOptional({ description: 'Número de autorización DGI' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  @Field(() => String, { nullable: true })
  dgiAuthorizationNumber?: string;

  @ApiPropertyOptional({
    description: 'Fecha de autorización YYYY-MM-DD; null la quita',
    nullable: true,
  })
  @IsOptional()
  @Matches(ISO_DATE_PATTERN, {
    message: 'La fecha de autorización va como YYYY-MM-DD',
  })
  @Field(() => String, { nullable: true })
  dgiAuthorizationDate?: string | null;
}

@InputType()
export class SetBranchStatusInput {
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  uuid: string;

  @ApiProperty({ description: 'true la reabre, false la cierra' })
  @IsBoolean()
  @Field(() => Boolean)
  isActive: boolean;
}

@InputType()
export class SetMainBranchInput {
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  uuid: string;
}

/**
 * Configuración operativa de una sucursal.
 *
 * **Todos los campos son opcionales y `null` significa algo**: que esa sucursal
 * no decide y hereda lo de la tienda. Por eso no se puede usar `undefined` para
 * las dos cosas —"no lo mandes" y "ponelo en herencia"— y quien llama tiene que
 * mandar `null` explícito para volver a heredar.
 */
@InputType()
export class UpdateBranchSettingsInput {
  @IsNotEmpty()
  @IsUUID()
  @Field(() => String)
  branchUuid: string;

  @ApiPropertyOptional({ description: 'Permite vender sin existencias' })
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  allowNegativeStock?: boolean | null;

  @ApiPropertyOptional({ description: 'Permite vender al fiado' })
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  allowCreditSales?: boolean | null;

  @ApiPropertyOptional({ description: 'Liquida comisiones de vendedores' })
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  commissionEnabled?: boolean | null;

  @ApiPropertyOptional({
    description: 'Cada vendedor abre su propia caja, en vez de una compartida',
  })
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  cashSessionPerUser?: boolean | null;

  @ApiPropertyOptional({ description: 'Lista de precios por defecto' })
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  defaultPriceListUuid?: string | null;

  @ApiPropertyOptional({ description: 'Impuesto por defecto' })
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  defaultTaxUuid?: string | null;

  @ApiPropertyOptional({ description: 'Forma de cobro por defecto' })
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  defaultPaymentMethodUuid?: string | null;

  @ApiPropertyOptional({ description: 'Moneda, ISO 4217', example: 'NIO' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/, { message: 'La moneda va en tres letras, como NIO' })
  @Field(() => String, { nullable: true })
  currencyCode?: string | null;

  @ApiPropertyOptional({ example: 'America/Managua' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Field(() => String, { nullable: true })
  timezone?: string | null;
}
