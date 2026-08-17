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
        notes: 'Venta anulada',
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

  private formatCordobas(value: number): string {
    return `C$ ${value.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
