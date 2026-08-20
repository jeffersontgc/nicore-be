import { Field, Float, InputType, Int } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { CommissionRuleType } from '../../utils/enums';

/** Un plan de comisiones: el paquete de reglas que se le asigna a alguien. */
@InputType()
export class CommissionPlanInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Sin uuid, es un plan nuevo. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(150)
  @Field(() => String)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Field(() => String, { nullable: true })
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Field(() => String, { nullable: true })
  description?: string;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isActive?: boolean;
}

/**
 * Una regla de un plan.
 *
 * Los campos son opcionales porque **cada tipo de regla usa los suyos**: un
 * porcentaje sobre la venta necesita `percentage`; un fijo por artículo,
 * `fixedAmount`; una regla de producto, además el producto. El servicio
 * comprueba la combinación al guardar, y no al calcular: una regla incompleta no
 * falla, simplemente no comisiona nada, y eso se descubre cuando el vendedor ve
 * su liquidación en cero.
 */
@InputType()
export class CommissionRuleInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  planUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsEnum(CommissionRuleType)
  @Field(() => CommissionRuleType)
  ruleType: CommissionRuleType;

  /** Un 5 % se escribe `5`, no `0.05`. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  @Field(() => Float, { nullable: true })
  percentage?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Field(() => Float, { nullable: true })
  fixedAmount?: number;

  /**
   * El piso de **venta** para que la regla aplique, no de comisión.
   *
   * Sirve para "las ventas de menos de cien no comisionan", que es lo que evita
   * pagar comisión por vender un chicle.
   */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Field(() => Float, { nullable: true })
  minimumAmount?: number;

  /** Solo para el bono por meta: cuánto hay que cobrar para ganarlo. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Field(() => Float, { nullable: true })
  targetAmount?: number;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  productVariantUuid?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  categoryUuid?: string;

  /**
   * El desempate cuando dos reglas podrían aplicar a la misma línea.
   *
   * Mayor gana. A igualdad de prioridad manda la más específica: producto antes
   * que categoría, y categoría antes que la de toda la venta.
   */
  @IsOptional()
  @IsInt()
  @Field(() => Int, { nullable: true })
  priority?: number;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isActive?: boolean;
}

/** Ponerle un plan a una persona, con su vigencia. */
@InputType()
export class AssignPlanInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  employeeUuid: string;

  @IsUUID()
  @Field(() => String)
  planUuid: string;

  @IsISO8601()
  @Field(() => String)
  validFrom: string;

  /** Sin fecha de fin, la vigencia queda abierta. */
  @IsOptional()
  @IsISO8601()
  @Field(() => String, { nullable: true })
  validTo?: string;
}

/** Aprobar o liquidar lo devengado de una persona en un rango. */
@InputType()
export class SettlementInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsUUID()
  @Field(() => String)
  employeeUuid: string;

  @IsISO8601()
  @Field(() => String)
  from: string;

  @IsISO8601()
  @Field(() => String)
  to: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Field(() => String, { nullable: true })
  notes?: string;
}
