import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { CustomerCreditTransaction } from '../entities/customer-credit-transaction.entity';
import { CreditTransactionType } from '../../utils/enums';

/** Cuenta de fiado, con el saldo ya bloqueado para escribir sobre él. */
export interface CreditAccount {
  id: number;
  creditLimit: number;
  currentBalance: number;
  available: number;
}

/**
 * Fiado.
 *
 * **La cuenta es de la tienda, no de la sucursal.** Es la decisión que sostiene
 * todo el módulo: con una cuenta por sucursal, un cliente con límite de C$1.000
 * podría deber C$3.000 en tres locales sin saltarse ninguna regla. El
 * movimiento sí guarda dónde ocurrió. Ver docs/store-credit.md, sección 2.
 */
@Injectable()
export class CustomerCreditService {
  /**
   * Cuenta del cliente en la tienda, creándola si es su primer fiado.
   *
   * Va con `FOR UPDATE`: el saldo se va a leer para decidir y a escribir
   * después, y entre las dos cosas no puede colarse otra venta del mismo
   * cliente en otra caja.
   */
  async lockAccount(
    manager: EntityManager,
    storeId: number,
    customerId: number,
    defaultLimit: number,
  ): Promise<CreditAccount> {
    await manager.query(
      `
      INSERT INTO customer_credit_accounts
        (uuid, store_id, customer_id, credit_limit, current_balance)
      VALUES ($1, $2, $3, $4, 0)
      ON CONFLICT (store_id, customer_id) DO NOTHING
      `,
      [uuidv4(), storeId, customerId, defaultLimit],
    );

    const [row] = await manager.query<
      Array<{ id: string; credit_limit: string; current_balance: string }>
    >(
      `
      SELECT id, credit_limit, current_balance
        FROM customer_credit_accounts
       WHERE store_id = $1 AND customer_id = $2
         FOR UPDATE
      `,
      [storeId, customerId],
    );

    const creditLimit = Number(row.credit_limit);
    const currentBalance = Number(row.current_balance);
    return {
      id: Number(row.id),
      creditLimit,
      currentBalance,
      available: Math.max(creditLimit - currentBalance, 0),
    };
  }

  /**
   * Carga una venta fiada a la cuenta.
   *
   * **Pasarse del límite no bloquea**, y no es un descuido: bloquear en seco
   * hace que el cajero acabe anotando en un cuaderno aparte, y ahí se pierde el
   * sistema entero. El aviso lo da la pantalla y lo autoriza el dueño; aquí se
   * exige que esa autorización venga explícita en la petición, para que quede
   * la huella de que alguien la tomó. Ver docs/store-credit.md, sección 5.
   */
  async charge(
    manager: EntityManager,
    input: {
      account: CreditAccount;
      storeBranchId: number;
      amount: number;
      saleId: number;
      dueDate?: string;
      userId: number;
      /** true si el dueño autorizó pasar del límite. */
      overLimitApproved: boolean;
      customerName: string;
    },
  ): Promise<number> {
    if (input.amount > input.account.available && !input.overLimitApproved) {
      throw new BadRequestException(
        `A ${input.customerName} le quedan ${this.formatCordobas(input.account.available)} de crédito y esta venta se pasa por ${this.formatCordobas(input.amount - input.account.available)}. La tiene que autorizar el dueño.`,
      );
    }

    const balanceAfter = input.account.currentBalance + input.amount;

    const transaction = await manager.save(
      manager.create(CustomerCreditTransaction, {
        uuid: uuidv4(),
        creditAccountId: input.account.id,
        storeBranchId: input.storeBranchId,
        dueDate: input.dueDate,
        saleId: input.saleId,
        transactionType: CreditTransactionType.CHARGE,
        amount: input.amount,
        balanceAfter,
        createdBy: input.userId,
      }),
    );

    await manager.query(
      `UPDATE customer_credit_accounts
          SET current_balance = $2, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1`,
      [input.account.id, balanceAfter],
    );

    return transaction.id;
  }

  /**
   * Abona: baja la deuda cuando el cliente paga.
   *
   * Solo escribe el movimiento y el saldo. Dónde entra el dinero —la caja, el
   * banco— no es asunto suyo: lo resuelve quien la llama, que es el único que
   * sabe con qué se pagó. Ver `CreditPaymentsService`.
   */
  async settle(
    manager: EntityManager,
    input: {
      account: CreditAccount;
      storeBranchId: number;
      amount: number;
      userId: number;
      reference?: string;
      notes?: string;
    },
  ): Promise<{ id: number; uuid: string; balanceAfter: number }> {
    if (input.amount <= 0) {
      throw new BadRequestException('El abono tiene que ser mayor que cero.');
    }
    if (input.amount > input.account.currentBalance) {
      // Cobrar de más no es un abono, es un anticipo, y esta cuenta no lleva
      // saldo a favor: un saldo negativo se leería como crédito disponible y
      // acabaría fiándose contra dinero que no existe.
      throw new BadRequestException(
        `El abono se pasa de lo que se debe. El saldo es ${this.formatCordobas(input.account.currentBalance)}.`,
      );
    }

    const balanceAfter = Number(
      (input.account.currentBalance - input.amount).toFixed(2),
    );

    const transaction = await manager.save(
      manager.create(CustomerCreditTransaction, {
        uuid: uuidv4(),
        creditAccountId: input.account.id,
        storeBranchId: input.storeBranchId,
        transactionType: CreditTransactionType.PAYMENT,
        // El monto se guarda positivo y el tipo marca la dirección: una tabla
        // con importes de los dos signos obliga a interpretar cada fila.
        amount: input.amount,
        balanceAfter,
        reference: input.reference,
        notes: input.notes,
        createdBy: input.userId,
      }),
    );

    await this.writeBalance(manager, input.account.id, balanceAfter);
    return { id: transaction.id, uuid: transaction.uuid, balanceAfter };
  }

  /**
   * Ajusta el saldo a mano.
   *
   * Es lo que en el cuaderno se hace tachando: "le perdoné los 50", "me
   * equivoqué al anotar". Va con su propio tipo y con el motivo obligatorio,
   * porque un saldo que se mueve sin que nadie haya pagado ni comprado es
   * exactamente lo que hay que poder explicar seis meses después.
   */
  async adjust(
    manager: EntityManager,
    input: {
      account: CreditAccount;
      /** Positivo sube la deuda; negativo la baja. */
      amount: number;
      reason: string;
      userId: number;
    },
  ): Promise<number> {
    if (input.amount === 0) {
      throw new BadRequestException('Un ajuste de cero no cambia nada.');
    }

    const balanceAfter = Number(
      (input.account.currentBalance + input.amount).toFixed(2),
    );
    if (balanceAfter < 0) {
      throw new BadRequestException(
        `El ajuste deja el saldo en negativo. Lo que se debe son ${this.formatCordobas(input.account.currentBalance)}.`,
      );
    }

    const transaction = await manager.save(
      manager.create(CustomerCreditTransaction, {
        uuid: uuidv4(),
        creditAccountId: input.account.id,
        transactionType: CreditTransactionType.ADJUSTMENT,
        amount: Math.abs(input.amount),
        balanceAfter,
        notes: input.reason,
        createdBy: input.userId,
      }),
    );

    await this.writeBalance(manager, input.account.id, balanceAfter);
    return transaction.id;
  }

  /**
   * Revierte el cargo de una venta anulada.
   *
   * Se registra como `REVERSAL` en vez de borrar el `CHARGE`: el estado de
   * cuenta que el cliente puede pedir tiene que enseñar que se le fió y que se
   * le quitó, no un hueco.
   */
  async reverse(
    manager: EntityManager,
    input: {
      account: CreditAccount;
      storeBranchId: number;
      amount: number;
      saleId: number;
      userId: number;
      /** Por qué baja. Sin él se asume que la venta se anuló. */
      notes?: string;
    },
  ): Promise<void> {
    const balanceAfter = input.account.currentBalance - input.amount;

    await manager.save(
      manager.create(CustomerCreditTransaction, {
        uuid: uuidv4(),
        creditAccountId: input.account.id,
        storeBranchId: input.storeBranchId,
        saleId: input.saleId,
        transactionType: CreditTransactionType.REVERSAL,
        amount: input.amount,
        balanceAfter,
        notes: input.notes ?? 'Venta anulada',
        createdBy: input.userId,
      }),
    );

    await manager.query(
      `UPDATE customer_credit_accounts
          SET current_balance = $2, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1`,
      [input.account.id, balanceAfter],
    );
  }

  private async writeBalance(
    manager: EntityManager,
    accountId: number,
    balance: number,
  ): Promise<void> {
    await manager.query(
      `UPDATE customer_credit_accounts
          SET current_balance = $2::numeric, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1`,
      [accountId, balance],
    );
  }

  private formatCordobas(value: number): string {
    return `C$ ${value.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
