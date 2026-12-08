import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { PriceList } from '../../products/entities/price-list.entity';
import { CustomerStatus, CustomerType } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { resolveTaxIdChange, resolveTaxIdForCreate } from '../../utils/ruc';
import { Customer } from '../entities/customer.entity';
import { CustomerAddress } from '../entities/customer-address.entity';
import { CustomerCreditAccount } from '../entities/customer-credit-account.entity';
import {
  CreateCustomerInput,
  CustomerAddressInput,
  SetCreditTermsInput,
  UpdateCustomerInput,
} from '../dto/customer.input';

/**
 * La escritura de clientes.
 *
 * Separado de `CustomersService`, que solo lee, y de `CustomerCreditService`,
 * que solo mueve saldo. Este maneja la ficha: el cliente, sus direcciones y las
 * condiciones con las que se le fía.
 *
 * **El cliente se bloquea, no se borra.** Sus ventas y su estado de cuenta
 * siguen apuntando a él; borrarlo dejaría esas filas huérfanas y el historial
 * de fiado sin dueño. Las direcciones sí se quitan: son datos de agenda.
 */
@Injectable()
export class CustomersWriteService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── Cliente ──────────────────────────────────────────────────────────────

  /**
   * Da de alta un cliente.
   *
   * **Solo exige el nombre.** Es el alta rápida del mostrador: nombre, teléfono
   * y cédula si la trae. Un formulario que pide más se salta, y el cliente
   * termina anotado como "el de la moto" en un cuaderno.
   */
  async create(
    scope: TenantScope,
    input: CreateCustomerInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const name = this.assertName(input);

    return this.dataSource.transaction(async (manager) => {
      await this.assertDocumentFree(
        manager,
        storeId,
        input.identityDocument?.trim(),
      );

      const priceListId = input.priceListUuid
        ? await this.priceListId(manager, storeId, input.priceListUuid)
        : undefined;

      const customer = await manager.save(
        manager.create(Customer, {
          uuid: uuidv4(),
          storeId,
          type: input.type ?? CustomerType.PERSON,
          firstname: input.firstname?.trim() || undefined,
          lastname: input.lastname?.trim() || undefined,
          businessName: input.businessName?.trim() || undefined,
          identityDocument: input.identityDocument?.trim() || undefined,
          taxId: resolveTaxIdForCreate(input.taxId),
          email: input.email?.trim() || undefined,
          phone: input.phone?.trim() || undefined,
          priceListId,
          status: CustomerStatus.ACTIVE,
          creditEnabled: input.creditEnabled ?? false,
          notes: input.notes?.trim() || undefined,
        }),
      );

      // La cuenta se abre en el alta solo si se le va a fiar. Abrirla siempre
      // llenaría la lista de deudores de gente con saldo cero.
      if (input.creditEnabled) {
        await this.openAccount(
          manager,
          storeId,
          customer.id,
          input.creditLimit ??
            (await this.defaultCreditLimit(manager, storeId)),
        );
      }

      return {
        status: 'ok',
        uuid: customer.uuid,
        message: `${name} quedó registrado.`,
      };
    });
  }

  async update(
    scope: TenantScope,
    input: UpdateCustomerInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const customer = await this.owned(manager, storeId, input.uuid);

      if (input.identityDocument !== undefined) {
        await this.assertDocumentFree(
          manager,
          storeId,
          input.identityDocument.trim(),
          customer.id,
        );
      }

      // Vacío se guarda como `null`, no como `undefined`: `undefined` lo ignora
      // TypeORM, y entonces borrar un correo desde la pantalla no borraría nada.
      const trimmed = (value: string): string | null => value.trim() || null;

      const taxIdChange = resolveTaxIdChange(input.taxId, customer.taxId);

      const patch: Record<string, unknown> = {
        ...(input.firstname !== undefined && {
          firstname: trimmed(input.firstname),
        }),
        ...(input.lastname !== undefined && {
          lastname: trimmed(input.lastname),
        }),
        ...(input.businessName !== undefined && {
          businessName: trimmed(input.businessName),
        }),
        ...(input.identityDocument !== undefined && {
          identityDocument: trimmed(input.identityDocument),
        }),
        ...(taxIdChange.changed && { taxId: taxIdChange.value }),
        ...(input.email !== undefined && { email: trimmed(input.email) }),
        ...(input.phone !== undefined && { phone: trimmed(input.phone) }),
        ...(input.status !== undefined && { status: input.status }),
        ...(input.notes !== undefined && { notes: trimmed(input.notes) }),
        ...(input.priceListUuid !== undefined && {
          priceListId: input.priceListUuid.trim()
            ? await this.priceListId(manager, storeId, input.priceListUuid)
            : null,
        }),
      };

      await manager.update(Customer, customer.id, patch);

      return {
        status: 'ok',
        uuid: customer.uuid,
        message: 'Cliente guardado.',
      };
    });
  }

  // ─── Condiciones de fiado ─────────────────────────────────────────────────

  /**
   * Decide si se le fía y hasta cuánto.
   *
   * **Bajar el límite por debajo de lo que ya debe se permite.** Es justo lo
   * que se hace cuando alguien se atrasa: no se le quita lo que debe, se le
   * cierra el grifo. El disponible queda en cero y la próxima venta a crédito
   * necesitará la autorización del dueño.
   *
   * Apagar el crédito **no borra la cuenta**: el saldo y el historial siguen, y
   * seguirá pudiendo abonar. Solo deja de poder fiar.
   */
  async setCreditTerms(
    scope: TenantScope,
    input: SetCreditTermsInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const customer = await this.owned(manager, storeId, input.customerUuid);

      await manager.update(Customer, customer.id, {
        creditEnabled: input.creditEnabled,
      });

      const limit =
        input.creditLimit ?? (await this.defaultCreditLimit(manager, storeId));

      const existing = await manager.findOne(CustomerCreditAccount, {
        where: { storeId, customerId: customer.id },
      });

      if (existing) {
        await manager.update(CustomerCreditAccount, existing.id, {
          creditLimit: limit,
        });
      } else if (input.creditEnabled) {
        await this.openAccount(manager, storeId, customer.id, limit);
      }

      return {
        status: 'ok',
        uuid: customer.uuid,
        message: input.creditEnabled
          ? `Se le fía hasta ${this.formatCordobas(limit)}.`
          : 'Se le dejó de fiar. Su saldo y su historial siguen ahí.',
      };
    });
  }

  // ─── Direcciones ──────────────────────────────────────────────────────────

  async addAddress(
    scope: TenantScope,
    input: CustomerAddressInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const customer = await this.owned(manager, storeId, input.customerUuid);

      // La primera es la de siempre aunque nadie lo marque: con una sola
      // dirección, preguntar cuál es la principal no tiene alternativa.
      const isFirst =
        (await manager.count(CustomerAddress, {
          where: { customerId: customer.id },
        })) === 0;
      const isDefault = input.isDefault ?? isFirst;

      if (isDefault) {
        await manager.update(
          CustomerAddress,
          { customerId: customer.id },
          { isDefault: false },
        );
      }

      const address = await manager.save(
        manager.create(CustomerAddress, {
          uuid: uuidv4(),
          customerId: customer.id,
          label: input.label?.trim() || undefined,
          address: input.address.trim(),
          city: input.city?.trim() || undefined,
          state: input.state?.trim() || undefined,
          isDefault,
        }),
      );

      return {
        status: 'ok',
        uuid: address.uuid,
        message: 'Dirección agregada.',
      };
    });
  }

  async removeAddress(
    scope: TenantScope,
    uuid: string,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const [row] = await manager.query<
        Array<{ id: string; cid: string; is_default: boolean }>
      >(
        `SELECT a.id, a.customer_id AS cid, a.is_default
           FROM customer_addresses a
           JOIN customers c ON c.id = a.customer_id
          WHERE a.uuid = $1 AND c.store_id = $2`,
        [uuid, storeId],
      );
      if (!row) throw new NotFoundException(`Dirección ${uuid} no encontrada`);

      await manager.delete(CustomerAddress, { id: Number(row.id) });

      // Si se fue la principal, otra toma su lugar: tres direcciones y ninguna
      // marcada no dicen a dónde se lleva el pedido.
      if (row.is_default) {
        const [next] = await manager.find(CustomerAddress, {
          where: { customerId: Number(row.cid) },
          order: { id: 'ASC' },
          take: 1,
        });
        if (next) {
          await manager.update(CustomerAddress, next.id, { isDefault: true });
        }
      }

      return { status: 'ok', uuid, message: 'Dirección quitada.' };
    });
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  /**
   * Exige un nombre, de persona o de negocio.
   *
   * Un cliente sin nombre no se puede elegir en una venta ni buscar en una
   * lista: el registro existiría y sería inservible.
   */
  private assertName(input: CreateCustomerInput): string {
    const business = input.businessName?.trim();
    const person = [input.firstname, input.lastname]
      .filter(Boolean)
      .join(' ')
      .trim();
    if (!business && !person) {
      throw new BadRequestException(
        'El cliente necesita un nombre: el de la persona o el del negocio.',
      );
    }
    return person || (business as string);
  }

  /**
   * La cédula no se repite dentro de la tienda.
   *
   * No hay índice único que lo impida —hay clientes sin cédula, y son la
   * mayoría—, pero dos fichas con la misma cédula parten el fiado de una misma
   * persona en dos saldos, que es exactamente lo que el límite existe para
   * evitar.
   */
  private async assertDocumentFree(
    manager: EntityManager,
    storeId: number,
    document: string | undefined,
    exceptId?: number,
  ): Promise<void> {
    if (!document) return;

    const [row] = await manager.query<Array<{ id: string; name: string }>>(
      `SELECT id,
              coalesce(NULLIF(btrim(concat_ws(' ', firstname, lastname)), ''),
                       business_name, 'otro cliente') AS name
         FROM customers
        WHERE store_id = $1 AND identity_document = $2 AND deleted_at IS NULL
          AND ($3::bigint IS NULL OR id <> $3::bigint)
        LIMIT 1`,
      [storeId, document, exceptId ?? null],
    );

    if (row) {
      throw new BadRequestException(
        `Esa cédula ya es de ${row.name}. Buscalo en vez de crearlo otra vez: con dos fichas, su fiado se parte en dos saldos.`,
      );
    }
  }

  private async openAccount(
    manager: EntityManager,
    storeId: number,
    customerId: number,
    creditLimit: number,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO customer_credit_accounts
         (uuid, store_id, customer_id, credit_limit, current_balance, status)
       VALUES ($1, $2, $3, $4::numeric, 0, 'ACTIVE')
       ON CONFLICT (store_id, customer_id)
       DO UPDATE SET credit_limit = EXCLUDED.credit_limit,
                     updated_at = CURRENT_TIMESTAMP`,
      [uuidv4(), storeId, customerId, creditLimit],
    );
  }

  /** El límite que la tienda propone. Existe para no decidirlo uno por uno. */
  private async defaultCreditLimit(
    manager: EntityManager,
    storeId: number,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ limit: string }>>(
      `SELECT default_credit_limit AS limit FROM store_settings
        WHERE store_id = $1`,
      [storeId],
    );
    return row ? Number(row.limit) : 0;
  }

  private async priceListId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const list = await manager.findOne(PriceList, {
      where: { uuid, storeId },
    });
    if (!list) {
      throw new NotFoundException(
        `La lista de precios ${uuid} no es de esta tienda.`,
      );
    }
    return list.id;
  }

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

  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar en qué tienda se registra el cliente.',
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
