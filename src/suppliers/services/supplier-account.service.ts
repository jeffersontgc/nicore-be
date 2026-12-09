import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { SupplierTransactionType } from '../../utils/enums';
import { SupplierAccountTransaction } from '../entities/supplier-account-transaction.entity';
import { SupplierCreditAccount } from '../entities/supplier-credit-account.entity';

/** Cuenta del proveedor, con el saldo ya bloqueado para escribir sobre él. */
export interface LockedSupplierAccount {
  id: number;
  supplierId: number;
  creditLimit: number;
  currentBalance: number;
  available: number;
}

/**
 * Lo que se le debe a un proveedor.
 *
 * Es el espejo del fiado del cliente: allá el saldo sube cuando alguien se
 * lleva algo sin pagar, aquí sube cuando llega una factura sin pagar. La
 * diferencia importante es de dirección — **el saldo positivo es deuda
 * nuestra**, no del proveedor.
 *
 * Todos los métodos **reciben el `EntityManager`** de la operación que los
 * llama. Una deuda registrada cuya factura se cayó es plata que se debe sin
 * que exista el documento que la explica.
 */
@Injectable()
export class SupplierAccountService {
  /**
   * Toma la cuenta del proveedor y la bloquea, creándola si no existía.
   *
   * El bloqueo no es adorno: sin él, registrar dos facturas del mismo proveedor
   * al mismo tiempo lee el mismo saldo de partida dos veces y una de las dos
   * deudas se pierde.
   */
  async lockAccount(
    manager: EntityManager,
    storeId: number,
    supplierId: number,
    defaultCreditLimit = 0,
  ): Promise<LockedSupplierAccount> {
    await manager.query(
      `
      INSERT INTO supplier_credit_accounts
        (uuid, store_id, supplier_id, credit_limit, current_balance, status)
      VALUES ($1, $2, $3, $4::numeric, 0, 'ACTIVE')
      ON CONFLICT (store_id, supplier_id) DO NOTHING
      `,
      [uuidv4(), storeId, supplierId, defaultCreditLimit],
    );

    const [row] = await manager.query<
      Array<{ id: string; credit_limit: string; current_balance: string }>
    >(
      `SELECT id, credit_limit, current_balance
         FROM supplier_credit_accounts
        WHERE supplier_id = $1 AND store_id = $2
          FOR UPDATE`,
      [supplierId, storeId],
    );

    const creditLimit = Number(row.credit_limit);
    const currentBalance = Number(row.current_balance);

    return {
      id: Number(row.id),
      supplierId,
      creditLimit,
      currentBalance,
      available: Number((creditLimit - currentBalance).toFixed(2)),
    };
  }

  /**
   * Carga a la cuenta lo que quedó a crédito de una factura.
   *
   * **Avisa pero no bloquea al pasarse del límite.** Es al revés que con el
   * cliente: allá el límite protege de que nos deban de más, y aquí es una
   * referencia del proveedor sobre cuánto nos fía. Si el proveedor ya entregó
   * la mercadería, rechazar la factura no deshace la entrega — solo deja la
   * deuda sin registrar, que es peor.
   */
  async charge(
    manager: EntityManager,
    input: {
      account: LockedSupplierAccount;
      amount: number;
      purchaseId: number;
      userId: number;
      reference?: string;
    },
  ): Promise<number> {
    if (input.amount <= 0) {
      throw new BadRequestException(
        'El monto a crédito tiene que ser mayor que cero.',
      );
    }

    const balanceAfter = Number(
      (input.account.currentBalance + input.amount).toFixed(2),
    );

    const transaction = await manager.save(
      manager.create(SupplierAccountTransaction, {
        uuid: uuidv4(),
        supplierAccountId: input.account.id,
        purchaseId: input.purchaseId,
        transactionType: SupplierTransactionType.PURCHASE,
        amount: input.amount,
        balanceAfter,
        reference: input.reference,
        createdBy: input.userId,
      }),
    );

    await this.writeBalance(manager, input.account.id, balanceAfter);
    return transaction.id;
  }

  /** Abona: baja la deuda cuando se le paga al proveedor. */
  async settle(
    manager: EntityManager,
    input: {
      account: LockedSupplierAccount;
      amount: number;
      purchaseId?: number;
      purchasePaymentId?: number;
      userId: number;
      reference?: string;
    },
  ): Promise<number> {
    if (input.amount <= 0) {
      throw new BadRequestException('El abono tiene que ser mayor que cero.');
    }

    const balanceAfter = Number(
      (input.account.currentBalance - input.amount).toFixed(2),
    );

    const transaction = await manager.save(
      manager.create(SupplierAccountTransaction, {
        uuid: uuidv4(),
        supplierAccountId: input.account.id,
        purchaseId: input.purchaseId,
        purchasePaymentId: input.purchasePaymentId,
        transactionType: SupplierTransactionType.PAYMENT,
        // El monto se guarda positivo y el tipo marca la dirección, igual que
        // en la caja: una tabla con importes de los dos signos obliga a
        // interpretar cada fila para saber si suma o resta.
        amount: input.amount,
        balanceAfter,
        reference: input.reference,
        createdBy: input.userId,
      }),
    );

    await this.writeBalance(manager, input.account.id, balanceAfter);
    return transaction.id;
  }

  /**
   * Baja la deuda por una devolución al proveedor.
   *
   * Va con su propio tipo y no como abono: no se le pagó nada, se le devolvió
   * mercadería. El estado de cuenta que el proveedor puede pedir tiene que
   * distinguir las dos cosas.
   */
  async credit(
    manager: EntityManager,
    input: {
      account: LockedSupplierAccount;
      amount: number;
      purchaseReturnId: number;
      userId: number;
      reference?: string;
    },
  ): Promise<number> {
    const balanceAfter = Number(
      (input.account.currentBalance - input.amount).toFixed(2),
    );

    const transaction = await manager.save(
      manager.create(SupplierAccountTransaction, {
        uuid: uuidv4(),
        supplierAccountId: input.account.id,
        purchaseReturnId: input.purchaseReturnId,
        transactionType: SupplierTransactionType.RETURN,
        amount: input.amount,
        balanceAfter,
        reference: input.reference,
        createdBy: input.userId,
      }),
    );

    await this.writeBalance(manager, input.account.id, balanceAfter);
    return transaction.id;
  }

  /**
   * Revierte el cargo de una factura anulada.
   *
   * Se registra como `REVERSAL` en vez de borrar el `PURCHASE`: el estado de
   * cuenta tiene que enseñar que se registró la deuda y que se quitó, no un
   * hueco donde antes había una fila.
   */
  async reverse(
    manager: EntityManager,
    input: {
      account: LockedSupplierAccount;
      amount: number;
      purchaseId: number;
      userId: number;
    },
  ): Promise<void> {
    const balanceAfter = Number(
      (input.account.currentBalance - input.amount).toFixed(2),
    );

    await manager.save(
      manager.create(SupplierAccountTransaction, {
        uuid: uuidv4(),
        supplierAccountId: input.account.id,
        purchaseId: input.purchaseId,
        transactionType: SupplierTransactionType.REVERSAL,
        amount: input.amount,
        balanceAfter,
        createdBy: input.userId,
      }),
    );

    await this.writeBalance(manager, input.account.id, balanceAfter);
  }

  /**
   * Baja la deuda por una retención IR hecha al proveedor al pagarle.
   *
   * Tipo propio y no un abono: no salió dinero hacia el proveedor, se retuvo
   * para la DGI. El estado de cuenta tiene que distinguirlo.
   */
  async withhold(
    manager: EntityManager,
    input: {
      account: LockedSupplierAccount;
      amount: number;
      purchaseId: number;
      irWithholdingId: number;
      userId: number;
      reference?: string;
    },
  ): Promise<void> {
    await this.writeWithholdingMovement(
      manager,
      input,
      SupplierTransactionType.WITHHOLDING,
      Number((input.account.currentBalance - input.amount).toFixed(2)),
    );
  }

  /** Sube la deuda otra vez: la retención se anuló o se reemitió más chica. */
  async unwithhold(
    manager: EntityManager,
    input: {
      account: LockedSupplierAccount;
      amount: number;
      purchaseId: number;
      irWithholdingId: number;
      userId: number;
      reference?: string;
    },
  ): Promise<void> {
    await this.writeWithholdingMovement(
      manager,
      input,
      SupplierTransactionType.WITHHOLDING_VOID,
      Number((input.account.currentBalance + input.amount).toFixed(2)),
    );
  }

  private async writeWithholdingMovement(
    manager: EntityManager,
    input: {
      account: LockedSupplierAccount;
      amount: number;
      purchaseId: number;
      irWithholdingId: number;
      userId: number;
      reference?: string;
    },
    transactionType: SupplierTransactionType,
    balanceAfter: number,
  ): Promise<void> {
    if (input.amount <= 0) {
      throw new BadRequestException(
        'El monto de la retención tiene que ser mayor que cero.',
      );
    }

    await manager.save(
      manager.create(SupplierAccountTransaction, {
        uuid: uuidv4(),
        supplierAccountId: input.account.id,
        purchaseId: input.purchaseId,
        irWithholdingId: input.irWithholdingId,
        transactionType,
        amount: input.amount,
        balanceAfter,
        reference: input.reference,
        createdBy: input.userId,
      }),
    );

    await this.writeBalance(manager, input.account.id, balanceAfter);
  }

  private async writeBalance(
    manager: EntityManager,
    accountId: number,
    balance: number,
  ): Promise<void> {
    await manager.update(SupplierCreditAccount, accountId, {
      currentBalance: balance,
    });
  }
}
