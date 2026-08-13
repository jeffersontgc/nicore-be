import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Account } from './entities/account.entity';
import { AccountingAccountMapping } from './entities/accounting-account-mapping.entity';
import { AccountingJournal } from './entities/accounting-journal.entity';
import { AccountingPeriod } from './entities/accounting-period.entity';
import { BankReconciliation } from './entities/bank-reconciliation.entity';
import { BankTransaction } from './entities/bank-transaction.entity';
import { FinancialAccount } from './entities/financial-account.entity';
import { JournalEntry } from './entities/journal-entry.entity';
import { JournalEntryLine } from './entities/journal-entry-line.entity';
import { AccountingResolver } from './resolvers/accounting.resolver';
import { AccountingService } from './services/accounting.service';

/**
 * Módulo de contabilidad: catálogo de cuentas, diarios, períodos,
 * asientos contables y sus líneas, cuentas financieras, transacciones
 * bancarias y conciliaciones.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Account,
      AccountingJournal,
      AccountingPeriod,
      AccountingAccountMapping,
      JournalEntry,
      JournalEntryLine,
      FinancialAccount,
      BankTransaction,
      BankReconciliation,
    ]),
  ],
  providers: [AccountingService, AccountingResolver],
  exports: [TypeOrmModule, AccountingService],
})
export class AccountingModule {}
