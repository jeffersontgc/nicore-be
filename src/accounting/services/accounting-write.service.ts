import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { AccountingPeriodStatus, JournalEntryStatus } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import {
  BankTransactionInput,
  FinancialAccountInput,
  JournalEntryInput,
  SaveAccountInput,
} from '../dto/accounting.input';
import { AccountingSetupService } from './accounting-setup.service';
import { PostingService } from './posting.service';
import { affectedRows } from '../../utils/sql/returning';

type Row = Record<string, string | null>;

const money = (value: string | null): number => Number(value ?? 0);

/**
 * Lo que se escribe a mano en la contabilidad.
 *
 * El motor de asientos cubre lo que la tienda opera; esto cubre lo que el motor
 * no puede saber: la depreciación del mes, el capital que puso el dueño, la
 * reclasificación de una partida que quedó en la cuenta de paso, y el mundo
 * bancario —que vive fuera del sistema y solo se puede conciliar—.
 *
 * **Nada se borra.** Un asiento equivocado se anula o se revierte, nunca se
 * elimina: un libro con huecos en la numeración es un libro que no sirve como
 * prueba, y es lo primero que un auditor mira.
 */
@Injectable()
export class AccountingWriteService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly setup: AccountingSetupService,
    private readonly posting: PostingService,
  ) {}

  // ─── Asientos manuales ────────────────────────────────────────────────────

  /**
   * Crea un asiento a mano.
   *
   * **Nace en borrador.** Un asiento manual lo teclea una persona con veinte
   * cifras delante, y la probabilidad de equivocarse es alta; el borrador da la
   * oportunidad de releerlo antes de que entre al balance. El del motor nace
   * asentado porque nadie lo teclea.
   *
   * La validación de que cuadre la hace el motor, no este servicio: es la misma
   * regla y tener dos copias significa que un día divergen.
   */
  async createEntry(
    scope: TenantScope,
    input: JournalEntryInput,
    userId: number,
  ): Promise<SuccessResponse> {
    const storeId = await this.setup.storeId(scope, input.storeUuid);

    if (input.lines.length < 2) {
      throw new BadRequestException(
        'Un asiento necesita al menos dos líneas: de dónde sale y a dónde va.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const accounts = await this.resolveAccounts(
        manager,
        storeId,
        input.lines.map((line) => line.accountUuid),
      );

      const lines = input.lines.map((line) => ({
        accountId: accounts[line.accountUuid],
        debit: line.debit ?? 0,
        credit: line.credit ?? 0,
        description: line.description?.trim() || undefined,
        reference: line.reference?.trim() || null,
      }));

      await this.posting.write(manager, {
        storeId,
        journalCode: input.journalCode?.trim() || 'MAN',
        date: input.entryDate,
        description: input.description.trim(),
        // Sin origen: es lo que permite que un asiento manual se repita. El
        // índice único solo actúa sobre los que vienen de un documento.
        sourceType: null,
        sourceId: null,
        reference: input.reference?.trim() || null,
        lines,
        userId,
        asDraft: true,
      });

      return {
        status: 'success',
        uuid: input.storeUuid,
        message: 'Asiento guardado en borrador. Revisalo y contabilizalo.',
      };
    });
  }

  /**
   * Reemplaza las líneas de un asiento en borrador.
   *
   * Solo en borrador: un asiento contabilizado ya está en el balance, y
   * cambiarlo por debajo haría que un estado impreso ayer dejara de coincidir
   * con el mismo estado impreso hoy. Para corregir uno contabilizado se
   * revierte y se hace otro, que es lo que deja rastro.
   */
  async updateEntry(
    scope: TenantScope,
    uuid: string,
    input: JournalEntryInput,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const entry = await this.lockEntry(manager, scope, uuid);
      if (entry.status !== JournalEntryStatus.DRAFT) {
        throw new ConflictException(
          `El asiento ${entry.entryNumber} ya está contabilizado. Para corregirlo, revertilo y hacé uno nuevo: así queda el rastro de qué se cambió.`,
        );
      }

      const accounts = await this.resolveAccounts(
        manager,
        entry.storeId,
        input.lines.map((line) => line.accountUuid),
      );

      const debits = input.lines.reduce(
        (sum, line) => sum + Math.round((line.debit ?? 0) * 100),
        0,
      );
      const credits = input.lines.reduce(
        (sum, line) => sum + Math.round((line.credit ?? 0) * 100),
        0,
      );
      if (debits !== credits) {
        throw new BadRequestException(
          `El asiento no cuadra: cargos ${(debits / 100).toFixed(2)} contra abonos ${(credits / 100).toFixed(2)}.`,
        );
      }
      if (debits === 0) {
        throw new BadRequestException('El asiento suma cero.');
      }

      const period = await this.setup.ensurePeriod(
        manager,
        entry.storeId,
        input.entryDate,
      );
      if (period.status !== AccountingPeriodStatus.OPEN) {
        throw new ConflictException(
          `El período de ${input.entryDate} está cerrado.`,
        );
      }

      // La fecha puede mover el asiento de período, así que se reasigna: un
      // borrador tecleado el 31 y corregido al 1 tiene que caer en el mes que
      // dice su fecha, no en el que estaba cuando se creó.
      await manager.query(
        `UPDATE journal_entries
            SET entry_date = $2::date, description = $3,
                accounting_period_id = $4, updated_at = now()
          WHERE id = $1`,
        [entry.id, input.entryDate, input.description.trim(), period.id],
      );

      // Las líneas se reemplazan enteras y no se parchean una a una: un asiento
      // es un todo que cuadra, y actualizar la mitad lo deja descuadrado en el
      // camino.
      await manager.query(
        `DELETE FROM journal_entry_lines WHERE journal_entry_id = $1`,
        [entry.id],
      );

      let lineNumber = 0;
      for (const line of input.lines) {
        lineNumber += 1;
        await manager.query(
          `INSERT INTO journal_entry_lines
             (journal_entry_id, account_id, line_number, description,
              debit, credit, reference)
           VALUES ($1, $2, $3, $4, $5::numeric, $6::numeric, $7)`,
          [
            entry.id,
            accounts[line.accountUuid],
            lineNumber,
            line.description?.trim() || input.description.trim(),
            line.debit ?? 0,
            line.credit ?? 0,
            line.reference?.trim() || null,
          ],
        );
      }

      return {
        status: 'success',
        uuid,
        message: `Asiento ${entry.entryNumber} actualizado.`,
      };
    });
  }

  /** Contabiliza un borrador: desde aquí entra al balance. */
  async postEntry(
    scope: TenantScope,
    uuid: string,
    userId: number,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const entry = await this.lockEntry(manager, scope, uuid);
      if (entry.status !== JournalEntryStatus.DRAFT) {
        throw new ConflictException(
          `El asiento ${entry.entryNumber} no está en borrador.`,
        );
      }

      // Se vuelve a comprobar que cuadre antes de contabilizar: entre crear el
      // borrador y contabilizarlo pudo cambiar, y este es el momento en el que
      // entra al balance.
      const [sums]: Row[] = await manager.query(
        `SELECT coalesce(sum(debit), 0) AS debit,
                coalesce(sum(credit), 0) AS credit,
                count(*) AS lines
           FROM journal_entry_lines WHERE journal_entry_id = $1`,
        [entry.id],
      );
      const debit = Math.round(money(sums.debit) * 100);
      const credit = Math.round(money(sums.credit) * 100);
      if (debit !== credit) {
        throw new BadRequestException(
          `El asiento ${entry.entryNumber} no cuadra: cargos ${(debit / 100).toFixed(2)} contra abonos ${(credit / 100).toFixed(2)}.`,
        );
      }
      if (debit === 0 || Number(sums.lines) < 2) {
        throw new BadRequestException(
          `El asiento ${entry.entryNumber} está vacío o suma cero.`,
        );
      }

      const [period]: Row[] = await manager.query(
        `SELECT status FROM accounting_periods WHERE id = $1`,
        [entry.periodId],
      );
      if (period.status !== AccountingPeriodStatus.OPEN) {
        throw new ConflictException(
          'El período de este asiento está cerrado. Reabrilo para poder contabilizarlo.',
        );
      }

      await manager.query(
        `UPDATE journal_entries
            SET status = 'POSTED'::journal_entry_status,
                posted_by = $2, posted_at = now(), updated_at = now()
          WHERE id = $1`,
        [entry.id, userId],
      );

      return {
        status: 'success',
        uuid,
        message: `Asiento ${entry.entryNumber} contabilizado.`,
      };
    });
  }

  /**
   * Anula un borrador.
   *
   * Solo borradores: lo que ya está en el balance se revierte, no se anula. La
   * diferencia importa —anular un asiento contabilizado lo haría desaparecer
   * del período sin dejar contrapartida, y el balance del mes cambiaría sin que
   * nada explique por qué—.
   */
  async voidEntry(
    scope: TenantScope,
    uuid: string,
    reason: string,
  ): Promise<SuccessResponse> {
    if (reason.trim().length < 4) {
      throw new BadRequestException('Escribí por qué se anula.');
    }

    return this.dataSource.transaction(async (manager) => {
      const entry = await this.lockEntry(manager, scope, uuid);
      if (entry.status !== JournalEntryStatus.DRAFT) {
        throw new ConflictException(
          `El asiento ${entry.entryNumber} ya está contabilizado. Usá "revertir": deja el asiento contrario y el rastro de los dos.`,
        );
      }

      await manager.query(
        `UPDATE journal_entries
            SET status = 'VOIDED'::journal_entry_status,
                description = description || ' · anulado: ' || $2,
                updated_at = now()
          WHERE id = $1`,
        [entry.id, reason.trim()],
      );

      return {
        status: 'success',
        uuid,
        message: `Asiento ${entry.entryNumber} anulado.`,
      };
    });
  }

  /**
   * Revierte un asiento contabilizado con su contrario.
   *
   * Es la única forma de deshacer algo que ya está en el balance. El asiento
   * nuevo lleva las mismas cuentas con los lados cambiados, así que la suma de
   * los dos es cero y el balance queda como antes —pero los dos asientos siguen
   * en el libro, que es lo que permite explicar el movimiento—.
   *
   * **La reversión va en la fecha de hoy y no en la del original.** Si el
   * período del original ya se cerró y se declaró, meter el contrario ahí
   * cambiaría un mes ya declarado. Lo correcto es que el ajuste caiga en el mes
   * abierto, que es también donde el contador lo espera.
   */
  async reverseEntry(
    scope: TenantScope,
    uuid: string,
    reason: string,
    userId: number,
  ): Promise<SuccessResponse> {
    if (reason.trim().length < 4) {
      throw new BadRequestException('Escribí por qué se revierte.');
    }

    return this.dataSource.transaction(async (manager) => {
      const entry = await this.lockEntry(manager, scope, uuid);
      if (entry.status !== JournalEntryStatus.POSTED) {
        throw new ConflictException(
          `Solo se revierte un asiento contabilizado. El ${entry.entryNumber} está en ${entry.status}.`,
        );
      }

      const [already]: Row[] = await manager.query(
        `SELECT entry_number FROM journal_entries
          WHERE reversed_entry_id = $1 AND status = 'POSTED'`,
        [entry.id],
      );
      if (already) {
        throw new ConflictException(
          `El asiento ${entry.entryNumber} ya está revertido por el ${already.entry_number}.`,
        );
      }

      const lines: Row[] = await manager.query(
        `SELECT account_id::text AS account_id, debit, credit, description,
                customer_id::text AS customer_id, supplier_id::text AS supplier_id,
                employee_id::text AS employee_id, reference
           FROM journal_entry_lines
          WHERE journal_entry_id = $1
          ORDER BY line_number`,
        [entry.id],
      );

      const today = new Date(Date.now() - 6 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);

      const reversalId = await this.posting.write(manager, {
        storeId: entry.storeId,
        journalCode: 'MAN',
        date: today,
        description: `Reversión de ${entry.entryNumber}: ${reason.trim()}`,
        sourceType: null,
        sourceId: null,
        reference: entry.entryNumber,
        // Los lados cambiados: lo que era cargo pasa a abono.
        lines: lines.map((line) => ({
          accountId: Number(line.account_id),
          debit: money(line.credit),
          credit: money(line.debit),
          description: line.description ?? undefined,
          customerId: line.customer_id ? Number(line.customer_id) : null,
          supplierId: line.supplier_id ? Number(line.supplier_id) : null,
          employeeId: line.employee_id ? Number(line.employee_id) : null,
          reference: line.reference,
        })),
        userId,
      });

      // El id lo devuelve `write`, no se busca con un `ORDER BY id DESC`: esa
      // búsqueda por descripción encontraba el asiento equivocado si dos
      // reversiones del mismo asiento entraban a la vez.
      if (reversalId === null) {
        throw new ConflictException(
          'No se pudo escribir la reversión. Volvé a intentar.',
        );
      }

      const [reversal]: Row[] = await manager.query(
        `SELECT entry_number FROM journal_entries WHERE id = $1`,
        [reversalId],
      );

      await manager.query(
        `UPDATE journal_entries
            SET reversed_entry_id = $2, updated_at = now()
          WHERE id = $1`,
        [reversalId, entry.id],
      );

      // **El original se queda en `POSTED`.** Es contraintuitivo y es lo
      // correcto: revertir no borra, añade el asiento contrario. Los dos suman
      // cero y los dos siguen en el balance.
      //
      // Marcarlo `REVERSED` parecía más expresivo y era un error de bulto: los
      // informes solo cuentan lo `POSTED`, así que el original desaparecía del
      // balance **además** de su contrapartida, y el efecto se aplicaba dos
      // veces. Un aporte de capital de 4 000 revertido dejaba el activo 4 000
      // por debajo de donde estaba antes de asentarlo.
      //
      // Que está revertido se sabe por el enlace —`reversed_entry_id` apunta a
      // él desde la reversión—, no por su estado. Así ningún informe necesita
      // acordarse de un caso especial, que es la clase de olvido que rompe un
      // balance seis meses después.

      return {
        status: 'success',
        uuid,
        message: `Asiento ${entry.entryNumber} revertido con el ${reversal.entry_number}.`,
      };
    });
  }

  // ─── El plan de cuentas ───────────────────────────────────────────────────

  /**
   * Crea o corrige una cuenta.
   *
   * **El código de una cuenta del sistema no se cambia** y la cuenta no se
   * borra: son las que el motor de asientos busca por su enlace, y quitarlas
   * dejaría la próxima venta sin dónde contabilizarse. El nombre sí, porque
   * cada contador les dice de una manera.
   *
   * Se apagan en vez de borrarse. Una cuenta con movimientos históricos no
   * puede desaparecer sin dejar el mayor de los meses anteriores sin nombre.
   */
  async saveAccount(
    scope: TenantScope,
    input: SaveAccountInput,
  ): Promise<SuccessResponse> {
    const storeId = await this.setup.storeId(scope, input.storeUuid);

    return this.dataSource.transaction(async (manager) => {
      const parentId = input.parentUuid
        ? await this.accountId(manager, storeId, input.parentUuid)
        : null;

      if (input.uuid) {
        const [existing]: Row[] = await manager.query(
          `SELECT id::text AS id, code, is_system FROM accounts
            WHERE uuid = $1 AND store_id = $2 FOR UPDATE`,
          [input.uuid, storeId],
        );
        if (!existing) throw new NotFoundException('Esa cuenta no existe.');

        const isSystem = Boolean(existing.is_system);
        if (isSystem && input.code.trim() !== existing.code) {
          throw new BadRequestException(
            `${existing.code} es una cuenta del sistema y su código no se puede cambiar: el motor de asientos la busca por ahí. El nombre sí.`,
          );
        }
        if (isSystem && input.isActive === false) {
          throw new BadRequestException(
            `${existing.code} es una cuenta del sistema y no se puede apagar: la próxima venta no tendría dónde contabilizarse.`,
          );
        }

        await manager.query(
          `UPDATE accounts
              SET code = $2, name = $3, description = $4, parent_id = $5,
                  account_type = $6::accounting_account_type,
                  normal_balance = $7::accounting_normal_balance,
                  allow_manual_entries = $8, is_active = $9, updated_at = now()
            WHERE id = $1`,
          [
            Number(existing.id),
            input.code.trim(),
            input.name.trim(),
            input.description?.trim() || null,
            parentId,
            input.accountType,
            input.normalBalance,
            input.allowManualEntries ?? true,
            input.isActive ?? true,
          ],
        );

        return {
          status: 'success',
          uuid: input.uuid,
          message: `Cuenta ${input.code.trim()} actualizada.`,
        };
      }

      const [duplicate]: Row[] = await manager.query(
        `SELECT id FROM accounts WHERE store_id = $1 AND code = $2`,
        [storeId, input.code.trim()],
      );
      if (duplicate) {
        throw new ConflictException(
          `Ya hay una cuenta con el código ${input.code.trim()}.`,
        );
      }

      const uuid = uuidv4();
      await manager.query(
        `INSERT INTO accounts
           (uuid, store_id, parent_id, code, name, account_type, normal_balance,
            description, is_system, is_control_account, allow_manual_entries,
            is_active)
         VALUES ($1, $2, $3, $4, $5, $6::accounting_account_type,
                 $7::accounting_normal_balance, $8, false, false, $9, $10)`,
        [
          uuid,
          storeId,
          parentId,
          input.code.trim(),
          input.name.trim(),
          input.accountType,
          input.normalBalance,
          input.description?.trim() || null,
          input.allowManualEntries ?? true,
          input.isActive ?? true,
        ],
      );

      return {
        status: 'success',
        uuid,
        message: `Cuenta ${input.code.trim()} creada.`,
      };
    });
  }

  /**
   * Cambia a qué cuenta apunta un enlace del motor.
   *
   * Es la pieza que permite adaptar el motor sin desplegar: si el contador
   * quiere que las ventas vayan a otra cuenta, cambia el enlace `SALES_REVENUE`
   * y desde el próximo asiento van ahí. Lo ya contabilizado no se mueve, y es
   * lo correcto: el libro dice lo que pasó cuando pasó.
   */
  async setMapping(
    scope: TenantScope,
    storeUuid: string,
    mappingCode: string,
    accountUuid: string,
  ): Promise<SuccessResponse> {
    const storeId = await this.setup.storeId(scope, storeUuid);

    const accountId = await this.accountId(
      this.dataSource.manager,
      storeId,
      accountUuid,
    );

    const [account]: Row[] = await this.dataSource.query(
      `SELECT code, name, allow_manual_entries FROM accounts WHERE id = $1`,
      [accountId],
    );
    if (!account.allow_manual_entries) {
      throw new BadRequestException(
        `${account.code} ${account.name} es una cuenta de control y no recibe movimientos.`,
      );
    }

    const result: unknown = await this.dataSource.query(
      `UPDATE accounting_account_mappings
          SET account_id = $3
        WHERE store_id = $1 AND mapping_code = $2
        RETURNING id`,
      [storeId, mappingCode.trim().toUpperCase(), accountId],
    );
    if (affectedRows(result) === 0) {
      throw new NotFoundException(`No existe el enlace ${mappingCode}.`);
    }

    return {
      status: 'success',
      uuid: accountUuid,
      message: `${mappingCode} ahora apunta a ${account.code} ${account.name}. Lo ya contabilizado no se mueve.`,
    };
  }

  // ─── Cuentas financieras y banco ──────────────────────────────────────────

  /** Crea o corrige una cuenta bancaria o una caja fuerte. */
  async saveFinancialAccount(
    scope: TenantScope,
    input: FinancialAccountInput,
  ): Promise<SuccessResponse> {
    const storeId = await this.setup.storeId(scope, input.storeUuid);

    const branchId = input.branchUuid
      ? await this.branchId(storeId, input.branchUuid)
      : null;
    const accountingAccountId = input.accountingAccountUuid
      ? await this.accountId(
          this.dataSource.manager,
          storeId,
          input.accountingAccountUuid,
        )
      : null;

    if (input.uuid) {
      const [existing]: Row[] = await this.dataSource.query(
        `SELECT id::text AS id FROM financial_accounts
          WHERE uuid = $1 AND store_id = $2`,
        [input.uuid, storeId],
      );
      if (!existing) throw new NotFoundException('Esa cuenta no existe.');

      // El saldo actual no se toca desde acá: lo mueven los movimientos
      // bancarios. Dejarlo editable convertiría el saldo en un número que
      // alguien escribe, y entonces no serviría para conciliar nada.
      await this.dataSource.query(
        `UPDATE financial_accounts
            SET name = $2, type = $3::financial_account_type, currency_code = $4,
                account_number = $5, bank_name = $6, store_branch_id = $7,
                accounting_account_id = $8, is_active = $9
          WHERE id = $1`,
        [
          Number(existing.id),
          input.name.trim(),
          input.type,
          input.currencyCode.trim().toUpperCase(),
          input.accountNumber?.trim() || null,
          input.bankName?.trim() || null,
          branchId,
          accountingAccountId,
          input.isActive ?? true,
        ],
      );

      return {
        status: 'success',
        uuid: input.uuid,
        message: `${input.name.trim()} actualizada.`,
      };
    }

    const uuid = uuidv4();
    await this.dataSource.query(
      `INSERT INTO financial_accounts
         (uuid, store_id, store_branch_id, name, type, currency_code,
          account_number, bank_name, accounting_account_id, opening_balance,
          current_balance, is_active)
       VALUES ($1, $2, $3, $4, $5::financial_account_type, $6, $7, $8, $9,
               $10::numeric, $10::numeric, $11)`,
      [
        uuid,
        storeId,
        branchId,
        input.name.trim(),
        input.type,
        input.currencyCode.trim().toUpperCase(),
        input.accountNumber?.trim() || null,
        input.bankName?.trim() || null,
        accountingAccountId,
        input.openingBalance ?? 0,
        input.isActive ?? true,
      ],
    );

    return {
      status: 'success',
      uuid,
      message: `${input.name.trim()} creada.`,
    };
  }

  /**
   * Registra un movimiento del estado de cuenta bancario.
   *
   * Se teclea del papel del banco, no lo genera el sistema: es justo lo que el
   * sistema **no** sabe, y por eso hay algo que conciliar. El saldo de la cuenta
   * se recalcula con el movimiento, así que el número que se compara contra el
   * estado del banco nunca lo escribe una persona.
   */
  async registerBankTransaction(
    scope: TenantScope,
    input: BankTransactionInput,
    userId: number,
  ): Promise<SuccessResponse> {
    if (input.amount <= 0) {
      throw new BadRequestException(
        'El monto va siempre en positivo: el tipo de movimiento dice si entra o sale.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const [account]: Row[] = await manager.query(
        `SELECT fa.id::text AS id, fa.name, fa.current_balance
           FROM financial_accounts fa
          WHERE fa.uuid = $1 AND fa.store_id = ANY($2::bigint[])
          FOR UPDATE`,
        [input.financialAccountUuid, scope.effectiveStoreIds],
      );
      if (!account) throw new NotFoundException('Esa cuenta no existe.');

      // Qué suma y qué resta. Va en un solo sitio: repartir el signo entre la
      // pantalla y el servicio garantiza que un día no coincidan.
      const adds = ['DEPOSIT', 'INTEREST', 'TRANSFER_IN'].includes(input.type);
      const subtracts = ['WITHDRAWAL', 'FEE', 'TRANSFER_OUT'].includes(
        input.type,
      );
      // Un ajuste puede ir en las dos direcciones; lo dice el signo pedido.
      const signed = adds
        ? input.amount
        : subtracts
          ? -input.amount
          : (input.increases ?? true)
            ? input.amount
            : -input.amount;

      const uuid = uuidv4();
      await manager.query(
        `INSERT INTO bank_transactions
           (uuid, financial_account_id, transaction_date, type, amount,
            reference, description, reconciled, created_by)
         VALUES ($1, $2, $3::date, $4::bank_transaction_type, $5::numeric,
                 $6, $7, false, $8)`,
        [
          uuid,
          Number(account.id),
          input.transactionDate,
          input.type,
          input.amount,
          input.reference?.trim() || null,
          input.description?.trim() || null,
          userId,
        ],
      );

      await manager.query(
        `UPDATE financial_accounts
            SET current_balance = current_balance + $2::numeric
          WHERE id = $1`,
        [Number(account.id), signed],
      );

      return {
        status: 'success',
        uuid,
        message: `Movimiento registrado en ${account.name}.`,
      };
    });
  }

  /** Borra un movimiento bancario mal tecleado y devuelve el saldo. */
  async deleteBankTransaction(
    scope: TenantScope,
    uuid: string,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const [transaction]: Row[] = await manager.query(
        `SELECT bt.id::text AS id, bt.amount, bt.type::text AS type,
                bt.reconciled, bt.financial_account_id::text AS account_id
           FROM bank_transactions bt
           JOIN financial_accounts fa ON fa.id = bt.financial_account_id
          WHERE bt.uuid = $1 AND fa.store_id = ANY($2::bigint[])
          FOR UPDATE OF bt`,
        [uuid, scope.effectiveStoreIds],
      );
      if (!transaction) {
        throw new NotFoundException('Ese movimiento no existe.');
      }
      if (transaction.reconciled) {
        throw new ConflictException(
          'Ese movimiento ya está conciliado. Desmarcalo de la conciliación antes de borrarlo.',
        );
      }

      const adds = ['DEPOSIT', 'INTEREST', 'TRANSFER_IN'].includes(
        transaction.type as string,
      );
      const amount = money(transaction.amount);

      await manager.query(`DELETE FROM bank_transactions WHERE id = $1`, [
        Number(transaction.id),
      ]);
      await manager.query(
        `UPDATE financial_accounts
            SET current_balance = current_balance - $2::numeric
          WHERE id = $1`,
        [Number(transaction.account_id), adds ? amount : -amount],
      );

      return { status: 'success', uuid, message: 'Movimiento borrado.' };
    });
  }

  // ─── Conciliación bancaria ────────────────────────────────────────────────

  /**
   * Abre una conciliación de un período del estado de cuenta.
   *
   * El saldo del sistema se toma **en el momento de abrirla** y se guarda: si se
   * recalculara al mirarla, la diferencia cambiaría cada vez que entra un
   * movimiento nuevo y la conciliación nunca cerraría.
   */
  async startReconciliation(
    scope: TenantScope,
    input: {
      financialAccountUuid: string;
      statementStartDate: string;
      statementEndDate: string;
      openingBalance: number;
      closingBalance: number;
    },
    userId: number,
  ): Promise<SuccessResponse> {
    if (input.statementStartDate > input.statementEndDate) {
      throw new BadRequestException('El período del estado está al revés.');
    }

    return this.dataSource.transaction(async (manager) => {
      const [account]: Row[] = await manager.query(
        `SELECT fa.id::text AS id, fa.name FROM financial_accounts fa
          WHERE fa.uuid = $1 AND fa.store_id = ANY($2::bigint[])`,
        [input.financialAccountUuid, scope.effectiveStoreIds],
      );
      if (!account) throw new NotFoundException('Esa cuenta no existe.');

      const [open]: Row[] = await manager.query(
        `SELECT id FROM bank_reconciliations
          WHERE financial_account_id = $1
            AND status IN ('DRAFT', 'IN_PROGRESS')`,
        [Number(account.id)],
      );
      if (open) {
        throw new ConflictException(
          `${account.name} ya tiene una conciliación abierta. Terminala o cancelala antes de abrir otra.`,
        );
      }

      // El saldo que el sistema cree que hay al cierre del estado: el inicial
      // más lo movido dentro del período.
      const [computed]: Row[] = await manager.query(
        `SELECT coalesce(sum(
                  CASE WHEN bt.type IN ('DEPOSIT','INTEREST','TRANSFER_IN')
                       THEN bt.amount ELSE -bt.amount END), 0) AS movido
           FROM bank_transactions bt
          WHERE bt.financial_account_id = $1
            AND bt.transaction_date BETWEEN $2::date AND $3::date`,
        [Number(account.id), input.statementStartDate, input.statementEndDate],
      );

      const systemBalance = input.openingBalance + money(computed.movido);
      const difference = input.closingBalance - systemBalance;

      const uuid = uuidv4();
      await manager.query(
        `INSERT INTO bank_reconciliations
           (uuid, financial_account_id, statement_start_date, statement_end_date,
            opening_balance, closing_balance, system_balance, difference_amount,
            status, created_by)
         VALUES ($1, $2, $3::date, $4::date, $5::numeric, $6::numeric,
                 $7::numeric, $8::numeric,
                 'IN_PROGRESS'::bank_reconciliation_status, $9)`,
        [
          uuid,
          Number(account.id),
          input.statementStartDate,
          input.statementEndDate,
          input.openingBalance,
          input.closingBalance,
          systemBalance,
          difference,
          userId,
        ],
      );

      return {
        status: 'success',
        uuid,
        message:
          Math.abs(difference) < 0.005
            ? `Conciliación abierta y ya cuadra: el banco y el sistema dicen lo mismo.`
            : `Conciliación abierta con una diferencia de ${difference.toFixed(2)}. Marcá los movimientos que sí aparecen en el estado.`,
      };
    });
  }

  /** Marca o desmarca un movimiento como visto en el estado de cuenta. */
  async toggleReconciled(
    scope: TenantScope,
    uuid: string,
    reconciled: boolean,
  ): Promise<SuccessResponse> {
    const result: unknown = await this.dataSource.query(
      `UPDATE bank_transactions bt
          SET reconciled = $2,
              reconciled_at = CASE WHEN $2 THEN now() ELSE NULL END
        WHERE bt.uuid = $1
          AND EXISTS (
            SELECT 1 FROM financial_accounts fa
             WHERE fa.id = bt.financial_account_id
               AND fa.store_id = ANY($3::bigint[])
          )
        RETURNING bt.id`,
      [uuid, reconciled, scope.effectiveStoreIds],
    );
    if (affectedRows(result) === 0) {
      throw new NotFoundException('Ese movimiento no existe.');
    }

    return {
      status: 'success',
      uuid,
      message: reconciled ? 'Marcado como conciliado.' : 'Desmarcado.',
    };
  }

  /**
   * Cierra la conciliación.
   *
   * **No se cierra con diferencia.** Es toda la razón de ser de una
   * conciliación: darla por terminada sabiendo que sobran o faltan cuatrocientos
   * córdobas es guardar el problema en un cajón, y el cajón se abre en la
   * auditoría. Si la diferencia es real —una comisión que el banco cobró y nadie
   * registró— se registra el movimiento que falta y entonces cuadra.
   */
  async completeReconciliation(
    scope: TenantScope,
    uuid: string,
    userId: number,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const [reconciliation]: Row[] = await manager.query(
        `SELECT br.id::text AS id, br.status,
                br.financial_account_id::text AS account_id,
                br.statement_start_date, br.statement_end_date,
                br.opening_balance, br.closing_balance
           FROM bank_reconciliations br
           JOIN financial_accounts fa ON fa.id = br.financial_account_id
          WHERE br.uuid = $1 AND fa.store_id = ANY($2::bigint[])
          FOR UPDATE OF br`,
        [uuid, scope.effectiveStoreIds],
      );
      if (!reconciliation) {
        throw new NotFoundException('Esa conciliación no existe.');
      }
      if (reconciliation.status === 'COMPLETED') {
        throw new ConflictException('Esa conciliación ya está terminada.');
      }

      // Se recalcula ahora, no se confía en lo guardado al abrirla: entre abrir
      // y cerrar es normal que se hayan registrado los movimientos que faltaban,
      // y es justo lo que se pretende.
      const [computed]: Row[] = await manager.query(
        `SELECT coalesce(sum(
                  CASE WHEN bt.type IN ('DEPOSIT','INTEREST','TRANSFER_IN')
                       THEN bt.amount ELSE -bt.amount END), 0) AS movido,
                count(*) FILTER (WHERE NOT bt.reconciled) AS pendientes
           FROM bank_transactions bt
          WHERE bt.financial_account_id = $1
            AND bt.transaction_date BETWEEN $2::date AND $3::date`,
        [
          Number(reconciliation.account_id),
          reconciliation.statement_start_date,
          reconciliation.statement_end_date,
        ],
      );

      const systemBalance =
        money(reconciliation.opening_balance) + money(computed.movido);
      const difference = money(reconciliation.closing_balance) - systemBalance;

      if (Math.abs(difference) >= 0.005) {
        throw new ConflictException(
          `Todavía hay una diferencia de ${difference.toFixed(2)} entre el estado del banco y el sistema. Registrá lo que falte —una comisión, un interés, un depósito no apuntado— y volvé a intentar: cerrar con diferencia es guardar el problema para la auditoría.`,
        );
      }
      if (Number(computed.pendientes) > 0) {
        throw new ConflictException(
          `Quedan ${computed.pendientes} movimiento(s) sin marcar. Si no aparecen en el estado del banco, borralos o corregí la fecha.`,
        );
      }

      await manager.query(
        `UPDATE bank_reconciliations
            SET status = 'COMPLETED'::bank_reconciliation_status,
                system_balance = $2::numeric, difference_amount = 0,
                completed_by = $3, completed_at = now(), updated_at = now()
          WHERE id = $1`,
        [Number(reconciliation.id), systemBalance, userId],
      );

      return {
        status: 'success',
        uuid,
        message: 'Conciliación terminada: el banco y el sistema cuadran.',
      };
    });
  }

  /** Cancela una conciliación abierta y desmarca lo que se marcó en ella. */
  async cancelReconciliation(
    scope: TenantScope,
    uuid: string,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const [reconciliation]: Row[] = await manager.query(
        `SELECT br.id::text AS id, br.status,
                br.financial_account_id::text AS account_id,
                br.statement_start_date, br.statement_end_date
           FROM bank_reconciliations br
           JOIN financial_accounts fa ON fa.id = br.financial_account_id
          WHERE br.uuid = $1 AND fa.store_id = ANY($2::bigint[])
          FOR UPDATE OF br`,
        [uuid, scope.effectiveStoreIds],
      );
      if (!reconciliation) {
        throw new NotFoundException('Esa conciliación no existe.');
      }
      if (reconciliation.status === 'COMPLETED') {
        throw new ConflictException(
          'Una conciliación terminada no se cancela: es la prueba de que ese mes cuadró.',
        );
      }

      // Se desmarca lo del período: las marcas eran de esta conciliación, y
      // dejarlas haría que la siguiente arrancara con trabajo ya hecho que
      // nadie revisó.
      await manager.query(
        `UPDATE bank_transactions
            SET reconciled = false, reconciled_at = NULL
          WHERE financial_account_id = $1
            AND transaction_date BETWEEN $2::date AND $3::date`,
        [
          Number(reconciliation.account_id),
          reconciliation.statement_start_date,
          reconciliation.statement_end_date,
        ],
      );

      await manager.query(
        `UPDATE bank_reconciliations
            SET status = 'CANCELLED'::bank_reconciliation_status, updated_at = now()
          WHERE id = $1`,
        [Number(reconciliation.id)],
      );

      return {
        status: 'success',
        uuid,
        message: 'Conciliación cancelada y las marcas deshechas.',
      };
    });
  }

  // ─── Ayudas ───────────────────────────────────────────────────────────────

  private async lockEntry(
    manager: EntityManager,
    scope: TenantScope,
    uuid: string,
  ): Promise<{
    id: number;
    storeId: number;
    periodId: number;
    entryNumber: string;
    status: JournalEntryStatus;
  }> {
    const [entry]: Row[] = await manager.query(
      `SELECT id::text AS id, store_id::text AS store_id,
              accounting_period_id::text AS period_id, entry_number, status
         FROM journal_entries
        WHERE uuid = $1 AND store_id = ANY($2::bigint[])
        FOR UPDATE`,
      [uuid, scope.effectiveStoreIds],
    );
    if (!entry) throw new NotFoundException('Ese asiento no existe.');
    return {
      id: Number(entry.id),
      storeId: Number(entry.store_id),
      periodId: Number(entry.period_id),
      entryNumber: entry.entry_number as string,
      status: entry.status as JournalEntryStatus,
    };
  }

  private async resolveAccounts(
    manager: EntityManager,
    storeId: number,
    uuids: string[],
  ): Promise<Record<string, number>> {
    const unique = [...new Set(uuids)];
    const rows: Row[] = await manager.query(
      `SELECT uuid::text AS uuid, id::text AS id FROM accounts
        WHERE store_id = $1 AND uuid = ANY($2::uuid[]) AND is_active = true`,
      [storeId, unique],
    );

    const found: Record<string, number> = {};
    for (const row of rows) found[row.uuid as string] = Number(row.id);

    const missing = unique.filter((uuid) => found[uuid] === undefined);
    if (missing.length > 0) {
      throw new BadRequestException(
        'Alguna de las cuentas del asiento no existe o está apagada.',
      );
    }
    return found;
  }

  private async accountId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row]: Row[] = await manager.query(
      `SELECT id::text AS id FROM accounts WHERE uuid = $1 AND store_id = $2`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException('Esa cuenta no existe.');
    return Number(row.id);
  }

  private async branchId(storeId: number, uuid: string): Promise<number> {
    const [row]: Row[] = await this.dataSource.query(
      `SELECT id::text AS id FROM store_branches
        WHERE uuid = $1 AND store_id = $2`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException('Esa sucursal no existe.');
    return Number(row.id);
  }
}
