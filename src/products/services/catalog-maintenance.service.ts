import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { AuditWriterService } from '../../audit/services/audit-writer.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { AuditAction } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import {
  CreatePriceListInput,
  SetPriceListActiveInput,
  SetTaxActiveInput,
  UpdatePriceListInput,
  UpdateTaxInput,
} from '../dto/catalog-maintenance.input';
import { PriceList } from '../entities/price-list.entity';
import { Tax } from '../entities/tax.entity';
import { assertClassificationMatchesRate } from '../tax-classification.rules';

interface Cambio {
  fieldName: string;
  oldValue: string;
  newValue: string;
}

/**
 * Mantener los impuestos y las listas de precios de la tienda.
 *
 * **Nada se borra, se desactiva.** Ocho tablas apuntan a cada uno de los dos:
 * una venta de hace tres meses sabe con qué impuesto se cobró y con qué lista
 * se le puso precio, y borrar la fila dejaría esa venta sin poder explicarse.
 * Desactivar la saca de donde se elige y deja lo registrado en paz.
 *
 * Estas operaciones **sí quedan en la auditoría**, a diferencia del alta rápida
 * de `CatalogSetupService`. La diferencia no es de gusto: cambiar una tasa o
 * retirar un impuesto cambia cuánto se le cobra al cliente a partir de ese
 * momento, y eso hay que poder explicarlo después.
 */
@Injectable()
export class CatalogMaintenanceService {
  constructor(
    @InjectRepository(Tax) private readonly taxRepo: Repository<Tax>,
    @InjectRepository(PriceList)
    private readonly priceListRepo: Repository<PriceList>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditWriterService,
  ) {}

  // ─── Impuestos ────────────────────────────────────────────────────────────

  async updateTax(
    scope: TenantScope,
    input: UpdateTaxInput,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const tax = await this.taxRepo.findOne({
      where: { uuid: input.uuid, storeId },
    });
    if (!tax) throw new NotFoundException('Ese impuesto no existe.');

    // Coherencia tipo/tasa sobre el estado resultante: lo enviado manda y lo
    // que falta se toma de lo guardado.
    assertClassificationMatchesRate(
      input.classification ?? tax.classification,
      input.rate ?? Number(tax.rate),
    );

    const cambios: Cambio[] = [];

    if (input.name !== undefined && input.name.trim() !== tax.name) {
      cambios.push({
        fieldName: 'name',
        oldValue: tax.name,
        newValue: input.name.trim(),
      });
      tax.name = input.name.trim();
    }

    if (input.code !== undefined) {
      const code = input.code.trim().toUpperCase();
      if (code !== tax.code) {
        // La base no tiene unique de (store_id, code) —solo de uuid—, así que
        // el choque se comprueba acá o no se comprueba en ningún lado.
        const tomado = await this.taxRepo.exists({
          where: { storeId, code, id: Not(tax.id) },
        });
        if (tomado) {
          throw new ConflictException(
            `Ya hay otro impuesto con el código ${code}.`,
          );
        }
        cambios.push({ fieldName: 'code', oldValue: tax.code, newValue: code });
        tax.code = code;
      }
    }

    if (input.rate !== undefined) {
      const antes = Number(tax.rate);
      if (Math.round(antes * 10000) !== Math.round(input.rate * 10000)) {
        cambios.push({
          fieldName: 'rate',
          oldValue: this.porcentaje(antes),
          newValue: this.porcentaje(input.rate),
        });
        tax.rate = input.rate;
      }
    }

    if (
      input.classification !== undefined &&
      input.classification !== tax.classification
    ) {
      cambios.push({
        fieldName: 'classification',
        oldValue: tax.classification,
        newValue: input.classification,
      });
      tax.classification = input.classification;
    }

    if (
      input.isInclusive !== undefined &&
      input.isInclusive !== tax.isInclusive
    ) {
      cambios.push({
        fieldName: 'isInclusive',
        oldValue: tax.isInclusive ? 'incluido' : 'se suma',
        newValue: input.isInclusive ? 'incluido' : 'se suma',
      });
      tax.isInclusive = input.isInclusive;
    }

    if (cambios.length === 0) {
      return { status: 'ok', uuid: tax.uuid, message: 'Sin cambios.' };
    }

    await this.guardar(
      () => this.taxRepo.save(tax),
      {
        entityType: 'taxes',
        entityId: tax.uuid,
        description: `Cambió el impuesto ${tax.name}`,
        storeId,
        userId,
        request,
      },
      cambios,
    );

    const tocaLaTasa = cambios.some((c) => c.fieldName === 'rate');
    return {
      status: 'ok',
      uuid: tax.uuid,
      message: tocaLaTasa
        ? `${tax.name} queda en ${this.porcentaje(Number(tax.rate))}. Las ventas ya cobradas no cambian.`
        : `${tax.name} guardado.`,
    };
  }

  async setTaxActive(
    scope: TenantScope,
    input: SetTaxActiveInput,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const tax = await this.taxRepo.findOne({
      where: { uuid: input.uuid, storeId },
    });
    if (!tax) throw new NotFoundException('Ese impuesto no existe.');

    if (tax.isActive === input.active) {
      return {
        status: 'ok',
        uuid: tax.uuid,
        message: input.active
          ? `${tax.name} ya estaba en uso.`
          : `${tax.name} ya estaba retirado.`,
      };
    }

    if (!input.active) {
      // Retirar el impuesto por defecto de la tienda dejaría a los productos
      // nuevos sin ninguno, y eso no se nota hasta que se cobra de menos.
      const [porDefecto] = await this.dataSource.query<Array<{ n: string }>>(
        `SELECT count(*)::text AS n FROM store_settings
          WHERE store_id = $1 AND default_tax_id = $2`,
        [storeId, tax.id],
      );
      if (Number(porDefecto?.n ?? 0) > 0) {
        throw new BadRequestException(
          `${tax.name} es el impuesto por defecto de la tienda. Elegí otro antes de retirarlo.`,
        );
      }
    }

    tax.isActive = input.active;
    await this.guardar(
      () => this.taxRepo.save(tax),
      {
        entityType: 'taxes',
        entityId: tax.uuid,
        description: input.active
          ? `Volvió a usar el impuesto ${tax.name}`
          : `Retiró el impuesto ${tax.name}`,
        storeId,
        userId,
        request,
      },
      [
        {
          fieldName: 'isActive',
          oldValue: input.active ? 'retirado' : 'en uso',
          newValue: input.active ? 'en uso' : 'retirado',
        },
      ],
    );

    return {
      status: 'ok',
      uuid: tax.uuid,
      message: input.active
        ? `${tax.name} vuelve a estar disponible.`
        : `${tax.name} ya no se ofrece. Lo ya cobrado con él no cambia.`,
    };
  }

  // ─── Listas de precios ────────────────────────────────────────────────────

  async createPriceList(
    scope: TenantScope,
    input: CreatePriceListInput,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const code = input.code.trim().toUpperCase();

    if (await this.priceListRepo.exists({ where: { storeId, code } })) {
      throw new ConflictException(`Ya hay una lista con el código ${code}.`);
    }

    // La primera es la de siempre: una tienda con una sola lista y ninguna
    // marcada por defecto no sabe con qué precio vender.
    const primera = !(await this.priceListRepo.exists({ where: { storeId } }));

    // La columna es obligatoria, así que "heredar" es leerla de la tienda y no
    // dejarla vacía: una lista sin moneda no se puede ni mostrar.
    const [tienda] = await this.dataSource.query<
      Array<{ currency_code: string }>
    >(`SELECT currency_code FROM stores WHERE id = $1`, [storeId]);

    const lista = this.priceListRepo.create({
      uuid: uuidv4(),
      storeId,
      name: input.name.trim(),
      code,
      currencyCode:
        input.currencyCode?.trim().toUpperCase() ??
        tienda?.currency_code ??
        'NIO',
      isDefault: primera,
      isActive: true,
    });

    await this.guardar(
      () => this.priceListRepo.save(lista),
      {
        entityType: 'price_lists',
        entityId: lista.uuid,
        description: `Creó la lista de precios ${lista.name}`,
        storeId,
        userId,
        request,
      },
      [{ fieldName: 'name', oldValue: '—', newValue: lista.name }],
    );

    return {
      status: 'ok',
      uuid: lista.uuid,
      message: primera
        ? `${lista.name} creada, y queda como la lista de siempre.`
        : `${lista.name} creada.`,
    };
  }

  async updatePriceList(
    scope: TenantScope,
    input: UpdatePriceListInput,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const lista = await this.priceListRepo.findOne({
      where: { uuid: input.uuid, storeId },
    });
    if (!lista) throw new NotFoundException('Esa lista no existe.');

    const cambios: Cambio[] = [];

    if (input.name !== undefined && input.name.trim() !== lista.name) {
      cambios.push({
        fieldName: 'name',
        oldValue: lista.name,
        newValue: input.name.trim(),
      });
      lista.name = input.name.trim();
    }

    if (input.code !== undefined) {
      const code = input.code.trim().toUpperCase();
      if (code !== lista.code) {
        const tomado = await this.priceListRepo.exists({
          where: { storeId, code, id: Not(lista.id) },
        });
        if (tomado) {
          throw new ConflictException(
            `Ya hay otra lista con el código ${code}.`,
          );
        }
        cambios.push({
          fieldName: 'code',
          // El código de una lista puede venir vacío: la columna es nullable
          // porque el alta rápida no lo pide.
          oldValue: lista.code ?? '—',
          newValue: code,
        });
        lista.code = code;
      }
    }

    // Marcar por defecto es lo único que toca **otras** filas, así que la
    // escritura va en transacción con el desmarcado de la anterior.
    const marcarPorDefecto = input.isDefault === true && !lista.isDefault;
    if (input.isDefault === false && lista.isDefault) {
      throw new BadRequestException(
        'No se puede dejar la tienda sin lista de siempre. Marcá otra y esta deja de serlo.',
      );
    }
    if (marcarPorDefecto) {
      if (!lista.isActive) {
        throw new BadRequestException(
          'Una lista retirada no puede ser la de siempre. Volvé a usarla primero.',
        );
      }
      cambios.push({ fieldName: 'isDefault', oldValue: 'no', newValue: 'sí' });
      lista.isDefault = true;
    }

    if (cambios.length === 0) {
      return { status: 'ok', uuid: lista.uuid, message: 'Sin cambios.' };
    }

    await this.dataSource.transaction(async (manager) => {
      if (marcarPorDefecto) {
        await manager.query(
          `UPDATE price_lists SET is_default = false, updated_at = CURRENT_TIMESTAMP
            WHERE store_id = $1 AND id <> $2 AND is_default = true`,
          [storeId, lista.id],
        );
      }
      await manager.getRepository(PriceList).save(lista);
      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'price_lists',
          entityId: lista.uuid,
          description: `Cambió la lista de precios ${lista.name}`,
          userId,
          storeId,
          request,
          changes: cambios,
        },
        manager,
      );
    });

    return {
      status: 'ok',
      uuid: lista.uuid,
      message: marcarPorDefecto
        ? `${lista.name} es ahora la lista de siempre.`
        : `${lista.name} guardada.`,
    };
  }

  async setPriceListActive(
    scope: TenantScope,
    input: SetPriceListActiveInput,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const lista = await this.priceListRepo.findOne({
      where: { uuid: input.uuid, storeId },
    });
    if (!lista) throw new NotFoundException('Esa lista no existe.');

    if (lista.isActive === input.active) {
      return {
        status: 'ok',
        uuid: lista.uuid,
        message: input.active
          ? `${lista.name} ya estaba en uso.`
          : `${lista.name} ya estaba retirada.`,
      };
    }

    if (!input.active && lista.isDefault) {
      throw new BadRequestException(
        `${lista.name} es la lista de siempre. Marcá otra antes de retirarla.`,
      );
    }

    lista.isActive = input.active;
    await this.guardar(
      () => this.priceListRepo.save(lista),
      {
        entityType: 'price_lists',
        entityId: lista.uuid,
        description: input.active
          ? `Volvió a usar la lista ${lista.name}`
          : `Retiró la lista ${lista.name}`,
        storeId,
        userId,
        request,
      },
      [
        {
          fieldName: 'isActive',
          oldValue: input.active ? 'retirada' : 'en uso',
          newValue: input.active ? 'en uso' : 'retirada',
        },
      ],
    );

    return {
      status: 'ok',
      uuid: lista.uuid,
      message: input.active
        ? `${lista.name} vuelve a estar disponible.`
        : `${lista.name} ya no se ofrece. Los precios que tiene guardados quedan.`,
    };
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  /** Guardar y dejar rastro, en una transacción. */
  private async guardar(
    escribir: () => Promise<unknown>,
    entrada: {
      entityType: string;
      entityId: string;
      description: string;
      storeId: number;
      userId: number;
      request?: RequestInfo;
    },
    cambios: Cambio[],
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await escribir();
      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: entrada.entityType,
          entityId: entrada.entityId,
          description: entrada.description,
          userId: entrada.userId,
          storeId: entrada.storeId,
          request: entrada.request,
          changes: cambios,
        },
        manager,
      );
    });
  }

  /** `0.15` → `15 %`. En el mensaje va como lo dice la gente. */
  private porcentaje(rate: number): string {
    const valor = rate * 100;
    const texto = Number.isInteger(valor) ? String(valor) : valor.toFixed(2);
    return `${texto} %`;
  }

  private singleStoreId(scope: TenantScope): number {
    const [storeId] = scope.effectiveStoreIds;
    if (!storeId || scope.effectiveStoreIds.length > 1) {
      throw new BadRequestException(
        'Elegí una tienda para tocar sus catálogos.',
      );
    }
    return storeId;
  }
}
