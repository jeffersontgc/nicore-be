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
import { CommissionRuleType } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import {
  AssignPlanInput,
  CommissionPlanInput,
  CommissionRuleInput,
} from '../dto/commission.input';
import { affectedRows } from '../../utils/sql/returning';

type Row = Record<string, string | null>;

/**
 * Los planes de comisión y a quién se le aplican.
 *
 * **Un plan no se borra nunca.** Se apaga. Las comisiones ya devengadas apuntan
 * a las reglas del plan, y borrarlo dejaría el histórico sin poder explicar de
 * dónde salió cada cifra —que es justo lo que un vendedor pregunta cuando no
 * está de acuerdo con su liquidación—.
 *
 * **La asignación tiene fechas y no se pisa.** Un vendedor puede tener un plan
 * hasta junio y otro desde julio; lo que no puede es tener dos a la vez, porque
 * entonces la misma venta comisionaría dos veces y nadie sabría cuál es la
 * buena. El servicio lo comprueba antes de escribir.
 */
@Injectable()
export class CommissionPlansService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── Planes ───────────────────────────────────────────────────────────────

  async savePlan(
    scope: TenantScope,
    input: CommissionPlanInput,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, input.storeUuid);

    if (input.uuid) {
      const [existing]: Row[] = await this.dataSource.query(
        `SELECT id::text AS id FROM commission_plans
          WHERE uuid = $1 AND store_id = $2`,
        [input.uuid, storeId],
      );
      if (!existing) throw new NotFoundException('Ese plan no existe.');

      // Apagar un plan que alguien tiene asignado dejaría a esa persona sin
      // comisionar sin que nada avise. Se pide desasignarla primero.
      if (input.isActive === false) {
        const [assigned]: Row[] = await this.dataSource.query(
          `SELECT count(*) AS total
             FROM employee_commission_plans ecp
            WHERE ecp.commission_plan_id = $1 AND ecp.is_active = true`,
          [Number(existing.id)],
        );
        if (Number(assigned.total) > 0) {
          throw new ConflictException(
            `Este plan lo tienen asignado ${assigned.total} persona(s). Quitáselo antes de apagarlo: si no, dejarían de comisionar sin que nada lo diga.`,
          );
        }
      }

      await this.dataSource.query(
        `UPDATE commission_plans
            SET name = $2, code = $3, description = $4, is_active = $5
          WHERE id = $1`,
        [
          Number(existing.id),
          input.name.trim(),
          input.code?.trim() || null,
          input.description?.trim() || null,
          input.isActive ?? true,
        ],
      );

      return {
        status: 'success',
        uuid: input.uuid,
        message: `Plan ${input.name.trim()} actualizado.`,
      };
    }

    if (input.code?.trim()) {
      const [duplicate]: Row[] = await this.dataSource.query(
        `SELECT id FROM commission_plans WHERE store_id = $1 AND code = $2`,
        [storeId, input.code.trim()],
      );
      if (duplicate) {
        throw new ConflictException(
          `Ya hay un plan con el código ${input.code.trim()}.`,
        );
      }
    }

    const uuid = uuidv4();
    await this.dataSource.query(
      `INSERT INTO commission_plans
         (uuid, store_id, name, code, description, is_active)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        uuid,
        storeId,
        input.name.trim(),
        input.code?.trim() || null,
        input.description?.trim() || null,
        input.isActive ?? true,
      ],
    );

    return {
      status: 'success',
      uuid,
      message: `Plan ${input.name.trim()} creado. Ahora agregale sus reglas.`,
    };
  }

  // ─── Reglas ───────────────────────────────────────────────────────────────

  /**
   * Crea o corrige una regla.
   *
   * **Cada tipo de regla exige lo suyo y se comprueba aquí.** Una regla de
   * porcentaje sin porcentaje, o de producto sin producto, no falla al
   * guardarse: falla en silencio al calcular, y el vendedor se entera al ver su
   * liquidación en cero.
   */
  async saveRule(
    scope: TenantScope,
    input: CommissionRuleInput,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, input.storeUuid);

    const [plan]: Row[] = await this.dataSource.query(
      `SELECT id::text AS id FROM commission_plans
        WHERE uuid = $1 AND store_id = $2`,
      [input.planUuid, storeId],
    );
    if (!plan) throw new NotFoundException('Ese plan no existe.');

    this.validateRule(input);

    return this.dataSource.transaction(async (manager) => {
      const variantId = input.productVariantUuid
        ? await this.variantId(manager, storeId, input.productVariantUuid)
        : null;
      const categoryId = input.categoryUuid
        ? await this.categoryId(manager, storeId, input.categoryUuid)
        : null;

      if (input.uuid) {
        const [existing]: Row[] = await manager.query(
          `SELECT r.id::text AS id
             FROM commission_rules r
             JOIN commission_plans p ON p.id = r.commission_plan_id
            WHERE r.uuid = $1 AND p.store_id = $2`,
          [input.uuid, storeId],
        );
        if (!existing) throw new NotFoundException('Esa regla no existe.');

        await manager.query(
          `UPDATE commission_rules
              SET rule_type = $2::commission_rule_type, percentage = $3,
                  fixed_amount = $4, minimum_amount = $5, target_amount = $6,
                  product_variant_id = $7, category_id = $8, priority = $9,
                  is_active = $10
            WHERE id = $1`,
          [
            Number(existing.id),
            input.ruleType,
            input.percentage ?? null,
            input.fixedAmount ?? null,
            input.minimumAmount ?? null,
            input.targetAmount ?? null,
            variantId,
            categoryId,
            input.priority ?? 0,
            input.isActive ?? true,
          ],
        );

        return {
          status: 'success',
          uuid: input.uuid,
          message:
            'Regla actualizada. Lo ya devengado no cambia; el próximo cálculo usa la regla nueva.',
        };
      }

      const uuid = uuidv4();
      await manager.query(
        `INSERT INTO commission_rules
           (uuid, commission_plan_id, rule_type, percentage, fixed_amount,
            minimum_amount, target_amount, product_variant_id, category_id,
            priority, is_active)
         VALUES ($1, $2, $3::commission_rule_type, $4, $5, $6, $7, $8, $9, $10,
                 $11)`,
        [
          uuid,
          Number(plan.id),
          input.ruleType,
          input.percentage ?? null,
          input.fixedAmount ?? null,
          input.minimumAmount ?? null,
          input.targetAmount ?? null,
          variantId,
          categoryId,
          input.priority ?? 0,
          input.isActive ?? true,
        ],
      );

      return { status: 'success', uuid, message: 'Regla agregada.' };
    });
  }

  /**
   * Apaga una regla.
   *
   * No se borra: los asientos de comisión ya devengados apuntan a ella, y sin la
   * regla no se podría explicar de dónde salió una cifra. Apagada deja de
   * aplicarse en el próximo cálculo y el histórico se mantiene legible.
   */
  async deactivateRule(
    scope: TenantScope,
    uuid: string,
  ): Promise<SuccessResponse> {
    const result: unknown = await this.dataSource.query(
      `UPDATE commission_rules r
          SET is_active = false
        WHERE r.uuid = $1
          AND EXISTS (
            SELECT 1 FROM commission_plans p
             WHERE p.id = r.commission_plan_id
               AND p.store_id = ANY($2::bigint[])
          )
        RETURNING r.id`,
      [uuid, scope.effectiveStoreIds],
    );
    if (affectedRows(result) === 0) {
      throw new NotFoundException('Esa regla no existe.');
    }
    return {
      status: 'success',
      uuid,
      message:
        'Regla apagada. Deja de aplicarse desde el próximo cálculo; lo ya devengado se queda.',
    };
  }

  // ─── Asignación ───────────────────────────────────────────────────────────

  /**
   * Le pone un plan a una persona, desde una fecha.
   *
   * **Comprueba que no se solapen.** Dos planes vigentes a la vez harían que la
   * misma venta comisionara dos veces, y el vendedor cobraría el doble sin que
   * nada lo señalara. Si la asignación nueva pisa a otra, se rechaza diciendo
   * cuál.
   */
  async assignPlan(
    scope: TenantScope,
    input: AssignPlanInput,
  ): Promise<SuccessResponse> {
    const storeId = await this.storeId(scope, input.storeUuid);

    if (input.validTo && input.validTo < input.validFrom) {
      throw new BadRequestException('La vigencia está al revés.');
    }

    return this.dataSource.transaction(async (manager) => {
      const [employee]: Row[] = await manager.query(
        `SELECT id::text AS id, btrim(firstname || ' ' || lastname) AS name
           FROM employees
          WHERE uuid = $1 AND store_id = $2 AND deleted_at IS NULL`,
        [input.employeeUuid, storeId],
      );
      if (!employee) throw new NotFoundException('Esa persona no existe.');

      const [plan]: Row[] = await manager.query(
        `SELECT id::text AS id, name FROM commission_plans
          WHERE uuid = $1 AND store_id = $2 AND is_active = true`,
        [input.planUuid, storeId],
      );
      if (!plan) {
        throw new NotFoundException('Ese plan no existe o está apagado.');
      }

      // Dos rangos se solapan si cada uno empieza antes de que el otro acabe.
      // Con `valid_to` nulo el rango es abierto, y `coalesce` a una fecha
      // imposible lo resuelve sin un caso especial.
      const [overlap]: Row[] = await manager.query(
        `SELECT p.name, ecp.valid_from::text AS desde,
                coalesce(ecp.valid_to::text, 'sin fin') AS hasta
           FROM employee_commission_plans ecp
           JOIN commission_plans p ON p.id = ecp.commission_plan_id
          WHERE ecp.employee_id = $1
            AND ecp.is_active = true
            AND ecp.valid_from <= coalesce($3::date, 'infinity'::date)
            AND coalesce(ecp.valid_to, 'infinity'::date) >= $2::date
          LIMIT 1`,
        [Number(employee.id), input.validFrom, input.validTo ?? null],
      );
      if (overlap) {
        throw new ConflictException(
          `${employee.name} ya tiene el plan "${overlap.name}" del ${overlap.desde} al ${overlap.hasta}. Cerrá esa vigencia antes de asignar otra: con dos planes a la vez, la misma venta comisionaría dos veces.`,
        );
      }

      await manager.query(
        `INSERT INTO employee_commission_plans
           (employee_id, commission_plan_id, valid_from, valid_to, is_active)
         VALUES ($1, $2, $3::date, $4::date, true)`,
        [
          Number(employee.id),
          Number(plan.id),
          input.validFrom,
          input.validTo ?? null,
        ],
      );

      return {
        status: 'success',
        uuid: input.employeeUuid,
        message: `${employee.name} pasa a comisionar con "${plan.name}" desde el ${input.validFrom}.`,
      };
    });
  }

  /**
   * Cierra la vigencia de un plan asignado.
   *
   * Se pone fecha de fin en vez de borrar la fila: las comisiones de las ventas
   * de ese período se calcularon con ese plan, y hay que poder decir con cuál.
   */
  async endAssignment(
    scope: TenantScope,
    employeeUuid: string,
    planUuid: string,
    validTo: string,
  ): Promise<SuccessResponse> {
    const result: unknown = await this.dataSource.query(
      `UPDATE employee_commission_plans ecp
          SET valid_to = $3::date,
              is_active = ($3::date >= CURRENT_DATE)
        WHERE ecp.employee_id = (
                SELECT id FROM employees
                 WHERE uuid = $1 AND store_id = ANY($4::bigint[])
              )
          AND ecp.commission_plan_id = (
                SELECT id FROM commission_plans
                 WHERE uuid = $2 AND store_id = ANY($4::bigint[])
              )
          AND ecp.is_active = true
        RETURNING ecp.id`,
      [employeeUuid, planUuid, validTo, scope.effectiveStoreIds],
    );
    if (affectedRows(result) === 0) {
      throw new NotFoundException('Esa asignación no existe.');
    }
    return {
      status: 'success',
      uuid: employeeUuid,
      message: `La vigencia se cierra el ${validTo}. Las ventas posteriores no comisionan con ese plan.`,
    };
  }

  // ─── Ayudas ───────────────────────────────────────────────────────────────

  /**
   * Comprueba que la regla tenga lo que su tipo necesita.
   *
   * Es la diferencia entre un error al guardar —que se corrige en el momento— y
   * una regla que no calcula nada y se descubre al ver una liquidación en cero.
   */
  private validateRule(input: CommissionRuleInput): void {
    const needsPercentage: CommissionRuleType[] = [
      CommissionRuleType.SALE_PERCENTAGE,
      CommissionRuleType.PRODUCT_PERCENTAGE,
      CommissionRuleType.CATEGORY_PERCENTAGE,
    ];
    const needsFixed: CommissionRuleType[] = [
      CommissionRuleType.FIXED_PER_SALE,
      CommissionRuleType.FIXED_PER_ITEM,
    ];

    if (needsPercentage.includes(input.ruleType)) {
      if (input.percentage === undefined || input.percentage === null) {
        throw new BadRequestException(
          'Esta regla es un porcentaje: hace falta decir cuánto.',
        );
      }
      if (input.percentage <= 0 || input.percentage > 100) {
        throw new BadRequestException(
          'El porcentaje va entre 0 y 100. Un 5 % se escribe 5, no 0.05.',
        );
      }
    }

    if (needsFixed.includes(input.ruleType)) {
      if (!input.fixedAmount || input.fixedAmount <= 0) {
        throw new BadRequestException(
          'Esta regla es un monto fijo: hace falta decir cuánto.',
        );
      }
    }

    if (
      input.ruleType === CommissionRuleType.PRODUCT_PERCENTAGE &&
      !input.productVariantUuid
    ) {
      throw new BadRequestException(
        'Una regla por producto necesita el producto. Sin él no aplicaría a nada.',
      );
    }

    if (
      input.ruleType === CommissionRuleType.CATEGORY_PERCENTAGE &&
      !input.categoryUuid
    ) {
      throw new BadRequestException(
        'Una regla por categoría necesita la categoría.',
      );
    }

    if (input.ruleType === CommissionRuleType.TARGET_BONUS) {
      if (!input.targetAmount || input.targetAmount <= 0) {
        throw new BadRequestException(
          'Un bono por meta necesita la meta: cuánto hay que cobrar para ganarlo.',
        );
      }
      if (!input.fixedAmount && !input.percentage) {
        throw new BadRequestException(
          'Un bono por meta necesita cuánto se paga al alcanzarla: un monto fijo o un porcentaje.',
        );
      }
    }
  }

  private async storeId(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<number> {
    const [row]: Row[] = await this.dataSource.query(
      `SELECT id::text AS id FROM stores
        WHERE uuid = $1 AND id = ANY($2::bigint[])`,
      [storeUuid, scope.effectiveStoreIds],
    );
    if (!row) throw new NotFoundException('Esa tienda no existe.');
    return Number(row.id);
  }

  private async variantId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row]: Row[] = await manager.query(
      `SELECT v.id::text AS id FROM product_variants v
        WHERE v.uuid = $1 AND v.store_id = $2`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException('Ese producto no existe.');
    return Number(row.id);
  }

  private async categoryId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row]: Row[] = await manager.query(
      `SELECT id::text AS id FROM categories
        WHERE uuid = $1 AND store_id = $2`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException('Esa categoría no existe.');
    return Number(row.id);
  }
}
