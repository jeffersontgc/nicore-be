import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { CashSessionsService } from '../../cash-registers/services/cash-sessions.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { StoreBranch } from '../../stores/entities/store-branch.entity';
import { CashMovementType, PaymentMethodType } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { Customer } from '../entities/customer.entity';
import {
  AdjustCreditInput,
  RegisterCreditPaymentInput,
  SetCreditDueDateInput,
} from '../dto/customer.input';
import { CustomerCreditService } from './customer-credit.service';

/** Una forma de pago ya resuelta. */
interface ResolvedMethod {
  id: number;
  type: PaymentMethodType;
  name: string;
}

/**
 * El cobro del fiado.
 *
 * `CustomerCreditService` escribe el movimiento y el saldo; este decide **de
 * dónde viene el dinero**, que es la parte que se pierde si nadie la resuelve.
 *
 * Tres reglas gobiernan lo que hay aquí:
 *
 * - **El abono en efectivo entra a la caja abierta**, con su propio tipo
 *   `CREDIT_PAYMENT`. Es plata que no corresponde a ninguna venta del turno: si
 *   entra sin registrarse, el arqueo de la noche sale sobrado y nadie sabe por
 *   qué; y si se registra como venta, el reporte del día miente.
 * - **Se puede abonar en cualquier sucursal.** La cuenta es de la tienda; la
 *   sucursal solo dice dónde entró el dinero.
 * - **Todo pasa en una transacción.** Un abono cuyo movimiento de caja se cayó
 *   es efectivo en la gaveta que no aparece en ningún lado.
 */
@Injectable()
export class CreditPaymentsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly credit: CustomerCreditService,
    private readonly sessions: CashSessionsService,
  ) {}

  /** Registra un abono y, si es en efectivo, lo mete en la caja abierta. */
  async registerPayment(
    scope: TenantScope,
    userId: number,
    input: RegisterCreditPaymentInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const customer = await this.owned(manager, storeId, input.customerUuid);
      const branch = await manager.findOne(StoreBranch, {
        where: { uuid: input.branchUuid, storeId },
      });
      if (!branch) {
        throw new NotFoundException(
          `La sucursal ${input.branchUuid} no es de esta tienda.`,
        );
      }

      const account = await this.credit.lockAccount(
        manager,
        storeId,
        customer.id,
        0,
      );
      if (account.currentBalance <= 0) {
        throw new BadRequestException(`${this.nameOf(customer)} no debe nada.`);
      }

      const method = input.paymentMethodUuid
        ? await this.method(manager, storeId, input.paymentMethodUuid)
        : null;
      const isCash = method === null || method.type === PaymentMethodType.CASH;

      // Sin forma de pago se asume efectivo: es lo que ocurre nueve de cada
      // diez veces, y tratarlo como "otro medio" dejaría el dinero fuera de la
      // caja justo en el caso más común.
      const session = isCash
        ? await this.sessions.currentSession(scope, userId)
        : null;

      if (isCash && !session) {
        throw new BadRequestException(
          'Para recibir un abono en efectivo hace falta una caja abierta: el dinero entra a la gaveta y tiene que quedar registrado.',
        );
      }

      const payment = await this.credit.settle(manager, {
        account,
        storeBranchId: branch.id,
        amount: input.amount,
        userId,
        reference: input.reference,
        notes: input.notes,
      });

      if (session) {
        await manager.query(
          `INSERT INTO cash_movements
             (uuid, cash_session_id, movement_type, amount, credit_transaction_id,
              reference, description, created_by)
           VALUES ($1, $2, $3, $4::numeric, $5, $6, $7, $8)`,
          [
            uuidv4(),
            session.id,
            CashMovementType.CREDIT_PAYMENT,
            input.amount,
            payment.id,
            input.reference ?? null,
            `Abono de ${this.nameOf(customer)}`,
            userId,
          ],
        );
      }

      const left = payment.balanceAfter;
      return {
        status: 'ok',
        uuid: payment.uuid,
        message:
          left <= 0
            ? `${this.nameOf(customer)} quedó al día.`
            : `Abono recibido. Quedan debiendo ${this.formatCordobas(left)}.`,
      };
    });
  }

  /** Ajusta el saldo a mano, con su motivo. */
  async adjust(
    scope: TenantScope,
    userId: number,
    input: AdjustCreditInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const customer = await this.owned(manager, storeId, input.customerUuid);
      const account = await this.credit.lockAccount(
        manager,
        storeId,
        customer.id,
        0,
      );

      await this.credit.adjust(manager, {
        account,
        amount: input.amount,
        reason: input.reason.trim(),
        userId,
      });

      return {
        status: 'ok',
        uuid: customer.uuid,
        message:
          input.amount < 0
            ? `Se le bajaron ${this.formatCordobas(Math.abs(input.amount))} a ${this.nameOf(customer)}.`
            : `Se le cargaron ${this.formatCordobas(input.amount)} a ${this.nameOf(customer)}.`,
      };
    });
  }

  /**
   * Pone o corrige la fecha de pago de un fiado.
   *
   * Va sobre el movimiento y no sobre el cliente porque cada fiado se promete
   * por su cuenta: "el de la quincena" y "el del sábado" son dos fechas del
   * mismo deudor. Sin fecha hay deudores pero no morosos, y la lista de
   * cobranza se queda sin el orden que la hace útil.
   */
  async setDueDate(
    scope: TenantScope,
    input: SetCreditDueDateInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    // La fecha se puede dar de dos maneras: exacta, o en días desde que se
    // fió. La segunda es como se habla —"a quince días"— y ahorra sacar el
    // calendario en el mostrador.
    const dueDate = input.dueDate?.trim() || null;

    const rows = await this.dataSource.query<Array<{ id: string }>>(
      `UPDATE customer_credit_transactions t
          SET due_date = CASE
                WHEN $3::date IS NOT NULL THEN $3::date
                WHEN $4::int  IS NOT NULL THEN (t.created_at::date + $4::int)
                ELSE NULL
              END
         FROM customer_credit_accounts a
        WHERE t.credit_account_id = a.id
          AND t.uuid = $1 AND a.store_id = $2
          AND t.transaction_type = 'CHARGE'
        RETURNING t.id`,
      [input.transactionUuid, storeId, dueDate, input.days ?? null],
    );

    if (rows.length === 0) {
      throw new NotFoundException(
        'Ese fiado no existe, o no es un cargo al que se le pueda poner fecha.',
      );
    }

    return {
      status: 'ok',
      uuid: input.transactionUuid,
      message:
        dueDate !== null || input.days !== undefined
          ? 'Fecha de pago guardada.'
          : 'Se le quitó la fecha de pago.',
    };
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  private async owned(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<Customer> {
    const customer = await manager.findOne(Customer, {
      where: { uuid, storeId },
    });
    if (!customer) throw new NotFoundException(`Cliente ${uuid} no encontrado`);
    return customer;
  }

  private async method(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<ResolvedMethod> {
    const [row] = await manager.query<
      Array<{ id: string; type: PaymentMethodType; name: string }>
    >(
      `SELECT id, type, name FROM payment_methods
        WHERE uuid = $1 AND store_id = $2 AND is_active`,
      [uuid, storeId],
    );
    if (!row) {
      throw new NotFoundException(`La forma de pago ${uuid} no está activa.`);
    }
    return { id: Number(row.id), type: row.type, name: row.name };
  }

  private nameOf(customer: Customer): string {
    return (
      customer.businessName?.trim() ||
      [customer.firstname, customer.lastname]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      'El cliente'
    );
  }

  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar en qué tienda se registra el movimiento.',
      );
    }
    return scope.requestedStoreId;
  }

  private formatCordobas(value: number): string {
    return `C$ ${value.toLocaleString('es-NI', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
}
