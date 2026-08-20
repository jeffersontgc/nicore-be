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
import { AccountingViewsResolver } from './resolvers/accounting-views.resolver';
import { AccountingService } from './services/accounting.service';
import { AccountingSetupService } from './services/accounting-setup.service';
import { AccountingViewsService } from './services/accounting-views.service';
import { AccountingWriteService } from './services/accounting-write.service';
import { PostingService } from './services/posting.service';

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
  providers: [
    AccountingService,
    AccountingSetupService,
    AccountingViewsService,
    AccountingWriteService,
    PostingService,
    AccountingResolver,
    AccountingViewsResolver,
  ],
  // `PostingService` y `AccountingSetupService` se exportan porque comisiones
  // los necesita: devengar una comisión escribe su propio asiento, y tiene que
  // ser con las mismas reglas —cuadre, período abierto, enlaces— y no con una
  // copia paralela que un día se desincronice.
  exports: [
    TypeOrmModule,
    AccountingService,
    AccountingSetupService,
    PostingService,
  ],
})
export class AccountingModule {}
