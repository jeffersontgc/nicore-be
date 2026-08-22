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
import { AuditAction, PaymentMethodType } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import {
  CreatePaymentMethodInput,
  SetPaymentMethodActiveInput,
  UpdatePaymentMethodInput,
} from '../dto/payment-method.input';
import { PaymentMethod } from '../entities/payment-method.entity';

interface Cambio {
  fieldName: string;
  oldValue: string;
  newValue: string;
}

/**
 * Las formas de cobro de la tienda.
 *
 * Dos reglas que no son evidentes y que este servicio hace cumplir:
 *
 * - **El tipo no se cambia después de crear.** El arqueo de un turno ya cerrado
 *   calcula cuánto entró por tarjeta y por transferencia uniendo al `type`
 *   **actual** del método, no al que tenía ese día. Cambiar una transferencia a
 *   efectivo reescribiría arqueos de hace meses. Si el tipo quedó mal, se
 *   retira ese método y se crea otro.
 * - **No se puede dejar la tienda sin ninguna forma activa.** Sin al menos una,
 *   el punto de venta no puede cobrar nada. Es el mismo agujero que hacía que
 *   una tienda recién dada de alta no pudiera vender, y desde la pantalla se
 *   volvería a abrir con tres clics.
 *
 * Y nada se borra: `sale_payments`, `purchase_payments`, `expense_payments` y
 * `sale_return_payments` apuntan aquí.
 */
@Injectable()
export class PaymentMethodsWriteService {
  constructor(
    @InjectRepository(PaymentMethod)
    private readonly repo: Repository<PaymentMethod>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditWriterService,
  ) {}

  async create(
    scope: TenantScope,
    input: CreatePaymentMethodInput,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const code = input.code.trim().toUpperCase();

    if (await this.repo.exists({ where: { storeId, code } })) {
      throw new ConflictException(
        `Ya hay una forma de cobro con el código ${code}.`,
      );
    }

    const metodo = this.repo.create({
      uuid: uuidv4(),
      storeId,
      name: input.name.trim(),
      code,
      type: input.type,
      requiresReference: input.requiresReference ?? false,
      // Lo decide el tipo, no quien da de alta: solo del efectivo sale vuelto,
      // y el punto de venta ya lo aplica así.
      allowsChange: input.type === PaymentMethodType.CASH,
      isActive: true,
    });

    await this.guardar(
      () => this.repo.save(metodo),
      {
        action: AuditAction.CREATE,
        entityType: 'payment_methods',
        entityId: metodo.uuid,
        description: `Creó la forma de cobro ${metodo.name}`,
        storeId,
        userId,
        request,
      },
      [{ fieldName: 'name', oldValue: '—', newValue: metodo.name }],
    );

    return {
      status: 'ok',
      uuid: metodo.uuid,
      message: `${metodo.name} ya se puede usar para cobrar.`,
    };
  }

  async update(
    scope: TenantScope,
    input: UpdatePaymentMethodInput,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const metodo = await this.repo.findOne({
      where: { uuid: input.uuid, storeId },
    });
    if (!metodo) throw new NotFoundException('Esa forma de cobro no existe.');

    const cambios: Cambio[] = [];

    if (input.name !== undefined && input.name.trim() !== metodo.name) {
      cambios.push({
        fieldName: 'name',
        oldValue: metodo.name,
        newValue: input.name.trim(),
      });
      metodo.name = input.name.trim();
    }

    if (input.code !== undefined) {
      const code = input.code.trim().toUpperCase();
      if (code !== metodo.code) {
        const tomado = await this.repo.exists({
          where: { storeId, code, id: Not(metodo.id) },
        });
        if (tomado) {
          throw new ConflictException(
            `Ya hay otra forma de cobro con el código ${code}.`,
          );
        }
        cambios.push({
          fieldName: 'code',
          oldValue: metodo.code,
          newValue: code,
        });
        metodo.code = code;
      }
    }

    if (
      input.requiresReference !== undefined &&
      input.requiresReference !== metodo.requiresReference
    ) {
      cambios.push({
        fieldName: 'requiresReference',
        oldValue: metodo.requiresReference ? 'sí' : 'no',
        newValue: input.requiresReference ? 'sí' : 'no',
      });
      metodo.requiresReference = input.requiresReference;
    }

    if (cambios.length === 0) {
      return { status: 'ok', uuid: metodo.uuid, message: 'Sin cambios.' };
    }

    await this.guardar(
      () => this.repo.save(metodo),
      {
        action: AuditAction.UPDATE,
        entityType: 'payment_methods',
        entityId: metodo.uuid,
        description: `Cambió la forma de cobro ${metodo.name}`,
        storeId,
        userId,
        request,
      },
      cambios,
    );

    return {
      status: 'ok',
      uuid: metodo.uuid,
      message: `${metodo.name} guardada.`,
    };
  }

  async setActive(
    scope: TenantScope,
    input: SetPaymentMethodActiveInput,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const metodo = await this.repo.findOne({
      where: { uuid: input.uuid, storeId },
    });
    if (!metodo) throw new NotFoundException('Esa forma de cobro no existe.');

    if (metodo.isActive === input.active) {
      return {
        status: 'ok',
        uuid: metodo.uuid,
        message: input.active
          ? `${metodo.name} ya estaba en uso.`
          : `${metodo.name} ya estaba retirada.`,
      };
    }

    if (!input.active) {
      // Sin ninguna forma activa, el punto de venta no puede cobrar. Es el
      // mismo agujero que dejaba a una tienda nueva sin poder vender, y desde
      // la pantalla se volvería a abrir con tres clics.
      const quedan = await this.repo.count({
        where: { storeId, isActive: true, id: Not(metodo.id) },
      });
      if (quedan === 0) {
        throw new BadRequestException(
          'Es la única forma de cobro activa. Sin ninguna, la tienda no puede vender.',
        );
      }

      const [porDefecto] = await this.dataSource.query<Array<{ n: string }>>(
        `SELECT count(*)::text AS n FROM store_settings
          WHERE store_id = $1 AND default_payment_method_id = $2`,
        [storeId, metodo.id],
      );
      if (Number(porDefecto?.n ?? 0) > 0) {
        throw new BadRequestException(
          `${metodo.name} es la forma de cobro por defecto de la tienda. Elegí otra antes de retirarla.`,
        );
      }
    }

    metodo.isActive = input.active;
    await this.guardar(
      () => this.repo.save(metodo),
      {
        action: AuditAction.UPDATE,
        entityType: 'payment_methods',
        entityId: metodo.uuid,
        description: input.active
          ? `Volvió a usar la forma de cobro ${metodo.name}`
          : `Retiró la forma de cobro ${metodo.name}`,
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
      uuid: metodo.uuid,
      message: input.active
        ? `${metodo.name} vuelve a estar disponible en el punto de venta.`
        : `${metodo.name} ya no se ofrece al cobrar. Lo cobrado con ella no cambia.`,
    };
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  private async guardar(
    escribir: () => Promise<unknown>,
    entrada: {
      action: AuditAction;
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
          action: entrada.action,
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

  private singleStoreId(scope: TenantScope): number {
    const [storeId] = scope.effectiveStoreIds;
    if (!storeId || scope.effectiveStoreIds.length > 1) {
      throw new BadRequestException(
        'Elegí una tienda para tocar sus formas de cobro.',
      );
    }
    return storeId;
  }
}
