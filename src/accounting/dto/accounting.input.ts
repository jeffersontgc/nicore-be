import { Field, Float, InputType } from '@nestjs/graphql';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import {
  AccountingAccountType,
  AccountingNormalBalance,
  BankTransactionType,
  FinancialAccountType,
} from '../../utils/enums';

/**
 * Una línea de asiento.
 *
 * Lleva cargo **y** abono en vez de un monto con signo. Es la forma en la que
 * un contador escribe y lee un asiento, y quien lo teclea puede comprobar de un
 * vistazo que las dos columnas suman igual. Con un monto firmado, un signo mal
 * puesto pasa desapercibido hasta que el balance no cuadra.
 */
@InputType()
export class JournalLineInput {
  @IsUUID()
  @Field(() => String)
  accountUuid: string;

  @IsNumber()
  @Min(0)
  @Field(() => Float, { defaultValue: 0 })
  debit: number;

  @IsNumber()
  @Min(0)
  @Field(() => Float, { defaultValue: 0 })
  credit: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  @Field(() => String, { nullable: true })
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  reference?: string;
}

/** Un asiento manual completo. */
@InputType()
export class JournalEntryInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsISO8601()
  @Field(() => String)
  entryDate: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(500)
  @Field(() => String)
  description: string;

  /** El diario. Sin él, va a `MAN`, que es el de los asientos a mano. */
  @IsOptional()
  @IsString()
  @Length(2, 10)
  @Field(() => String, { nullable: true })
  journalCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  reference?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JournalLineInput)
  @Field(() => [JournalLineInput])
  lines: JournalLineInput[];
}

/** Crear o corregir una cuenta del plan. */
@InputType()
export class SaveAccountInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  /** Sin uuid, es una cuenta nueva. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsNotEmpty()
  @IsString()
  @Length(1, 50)
  @Field(() => String)
  code: string;

  @IsNotEmpty()
  @IsString()
  @Length(2, 255)
  @Field(() => String)
  name: string;

  @IsEnum(AccountingAccountType)
  @Field(() => AccountingAccountType)
  accountType: AccountingAccountType;

  @IsEnum(AccountingNormalBalance)
  @Field(() => AccountingNormalBalance)
  normalBalance: AccountingNormalBalance;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  parentUuid?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Field(() => String, { nullable: true })
  description?: string;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  allowManualEntries?: boolean;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isActive?: boolean;
}

/** Una cuenta bancaria o una caja fuerte. */
@InputType()
export class FinancialAccountInput {
  @IsUUID()
  @Field(() => String)
  storeUuid: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  uuid?: string;

  @IsNotEmpty()
  @IsString()
  @Length(2, 150)
  @Field(() => String)
  name: string;

  @IsEnum(FinancialAccountType)
  @Field(() => FinancialAccountType)
  type: FinancialAccountType;

  @IsString()
  @Length(3, 3)
  @Field(() => String)
  currencyCode: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Field(() => String, { nullable: true })
  accountNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  @Field(() => String, { nullable: true })
  bankName?: string;

  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  branchUuid?: string;

  /** La cuenta del plan contra la que se contabiliza esta cuenta. */
  @IsOptional()
  @IsUUID()
  @Field(() => String, { nullable: true })
  accountingAccountUuid?: string;

  /**
   * El saldo con el que arranca. **Solo en el alta.**
   *
   * Después no se puede tocar: el saldo lo mueven los movimientos, y dejarlo
   * editable lo convertiría en un número que alguien escribe — y entonces no
   * serviría para conciliar nada contra el banco.
   */
  @IsOptional()
  @IsNumber()
  @Field(() => Float, { nullable: true })
  openingBalance?: number;

  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  isActive?: boolean;
}

/** Un movimiento del estado de cuenta del banco. */
@InputType()
export class BankTransactionInput {
  @IsUUID()
  @Field(() => String)
  financialAccountUuid: string;

  @IsISO8601()
  @Field(() => String)
  transactionDate: string;

  @IsEnum(BankTransactionType)
  @Field(() => BankTransactionType)
  type: BankTransactionType;

  /** Siempre en positivo: el tipo dice si entra o sale. */
  @IsPositive()
  @Field(() => Float)
  amount: number;

  /**
   * Solo para `ADJUSTMENT` y `OTHER`, que pueden ir en las dos direcciones.
   * Los demás tipos ya llevan su dirección implícita.
   */
  @IsOptional()
  @IsBoolean()
  @Field(() => Boolean, { nullable: true })
  increases?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Field(() => String, { nullable: true })
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Field(() => String, { nullable: true })
  description?: string;
}

/** Abrir una conciliación contra el estado de cuenta del banco. */
@InputType()
export class StartReconciliationInput {
  @IsUUID()
  @Field(() => String)
  financialAccountUuid: string;

  @IsISO8601()
  @Field(() => String)
  statementStartDate: string;

  @IsISO8601()
  @Field(() => String)
  statementEndDate: string;

  /** El saldo con el que abre el estado del banco. */
  @IsNumber()
  @Field(() => Float)
  openingBalance: number;

  /** El saldo con el que cierra el estado del banco. */
  @IsNumber()
  @Field(() => Float)
  closingBalance: number;
}
