import { CommissionPlan } from '../../../commissions/entities/commission-plan.entity';
import { CommissionEngineService } from '../../../commissions/services/commission-engine.service';
import { CommissionPlansService } from '../../../commissions/services/commission-plans.service';
import { CommissionSettlementsService } from '../../../commissions/services/commission-settlements.service';
import { PaymentMethod } from '../../../sales/entities/payment-method.entity';
import { CommissionRuleType } from '../../../utils/enums';
import { CatalogIndex } from './catalog.seed';
import { STAFF } from './data';
import { StaffIndex } from './staff.seed';
import { DemoContext, daysAgo, requireUuid } from './context';

/**
 * Las comisiones: el plan, sus reglas, a quién se le aplica, el devengo y una
 * liquidación pagada.
 *
 * ## El plan enseña la regla que nadie adivina
 *
 * Cinco por ciento en todo y ocho en herramienta manual. Con las dos reglas
 * activas, un martillo paga **ocho por ciento, no trece**: los porcentajes
 * compiten por la misma línea y gana el más específico. Es la confusión número
 * uno de cualquiera que arma un plan, y el plan de la demo existe en buena parte
 * para poder verlo con números.
 *
 * Encima va un bono por meta, que **sí se suma**: es la otra mitad de la
 * distinción.
 *
 * ## El devengo se calcula sobre lo cobrado
 *
 * Se corre `accrue` sobre el mes entero, después de las ventas y **después de los
 * abonos del fiado**. El orden importa: una venta fiada sin abonar no devenga
 * nada, y si el barrido corriera antes de los abonos la mitad de las comisiones
 * saldría en cero y habría que volver a calcular para verlas.
 *
 * ## Se paga a uno y se deja al otro
 *
 * Ana cobra su liquidación; Bayardo se queda con lo devengado sin autorizar.
 * Con todo pagado, el recorrido de autorizar → liquidar → pagar no se ve en
 * pantalla.
 */

export interface CommissionsOutcome {
  accrued: number;
  entries: number;
  settlementPaid: boolean;
}

export const seedCommissions = async (
  ctx: DemoContext,
  catalog: CatalogIndex,
  staff: StaffIndex,
): Promise<CommissionsOutcome> => {
  const plans = ctx.get(CommissionPlansService);
  const engine = ctx.get(CommissionEngineService);
  const settlements = ctx.get(CommissionSettlementsService);

  const planRepo = ctx.dataSource.getRepository(CommissionPlan);

  // ─── El plan y sus reglas ─────────────────────────────────────────────────

  let plan = await planRepo.findOne({
    where: { storeId: ctx.storeId, code: 'MOSTRADOR' },
  });

  if (!plan) {
    const planUuid = requireUuid(
      await plans.savePlan(ctx.scope, {
        storeUuid: ctx.storeUuid,
        name: 'Mostrador',
        code: 'MOSTRADOR',
        description: '5 % de lo cobrado, 8 % en herramienta, bono por meta',
      }),
      'plan de comisión',
    );

    // El general. Prioridad baja: pierde contra cualquier regla más específica.
    await plans.saveRule(ctx.scope, {
      storeUuid: ctx.storeUuid,
      planUuid,
      ruleType: CommissionRuleType.SALE_PERCENTAGE,
      percentage: 5,
      priority: 0,
    });

    // La de herramienta manual, que es lo que más margen deja. Prioridad alta:
    // en las líneas de esa categoría gana ella, **en vez** del cinco por ciento.
    const herr = catalog.categoryByCode.get('HERR');
    if (herr) {
      await plans.saveRule(ctx.scope, {
        storeUuid: ctx.storeUuid,
        planUuid,
        ruleType: CommissionRuleType.CATEGORY_PERCENTAGE,
        percentage: 8,
        categoryUuid: herr,
        priority: 10,
      });
    }

    // El bono se suma a lo anterior: cincuenta córdobas si cobra cuarenta mil
    // en el mes. Es la regla que enseña la diferencia entre sumar y competir.
    await plans.saveRule(ctx.scope, {
      storeUuid: ctx.storeUuid,
      planUuid,
      ruleType: CommissionRuleType.TARGET_BONUS,
      fixedAmount: 500,
      targetAmount: 40000,
      priority: 0,
    });

    plan = await planRepo.findOneOrFail({
      where: { storeId: ctx.storeId, code: 'MOSTRADOR' },
    });

    ctx.log('comisiones', 'plan Mostrador con tres reglas');
  }

  // ─── A quién se le aplica ─────────────────────────────────────────────────

  let assigned = 0;
  for (const person of STAFF) {
    if (person.commissionPlan !== 'MOSTRADOR') continue;

    const member = staff.byKey.get(person.key);
    if (!member) continue;

    const exists = await ctx.dataSource.query<{ id: number }[]>(
      `SELECT ecp.id
         FROM employee_commission_plans ecp
         JOIN employees e ON e.id = ecp.employee_id
        WHERE e.uuid = $1::uuid AND ecp.commission_plan_id = $2`,
      [member.employeeUuid, plan.id],
    );
    if (exists.length > 0) continue;

    await plans.assignPlan(ctx.scope, {
      storeUuid: ctx.storeUuid,
      employeeUuid: member.employeeUuid,
      planUuid: plan.uuid,
      // Desde antes del primer día sembrado: lo que se venda antes de la fecha
      // de inicio no comisiona, y con la fecha de hoy no comisionaría nada.
      validFrom: daysAgo(ctx.timezone, 60),
    });
    assigned += 1;
  }

  if (assigned > 0) {
    ctx.log('comisiones', `${assigned} personas con el plan asignado`);
  }

  // ─── El devengo ───────────────────────────────────────────────────────────

  // **Se barre hasta anteayer, no hasta hoy, y es a propósito.** Una tienda de
  // demostración donde todo está siempre calculado nunca enseña el aviso
  // principal del módulo —"hay comisión ganada que nadie ha calculado"—, que es
  // lo primero que la pantalla tiene que decir. Dejar dos días sin barrer es
  // además lo normal: el devengo se corre cada tanto, no después de cada venta.
  const from = daysAgo(ctx.timezone, 35);
  const to = daysAgo(ctx.timezone, 2);

  const outcome = await engine.accrue(
    ctx.scope,
    ctx.storeUuid,
    from,
    to,
    ctx.ownerUserId,
  );

  const created = outcome.reduce((sum, row) => sum + row.created, 0);
  const amount = outcome.reduce((sum, row) => sum + row.amount, 0);

  ctx.log(
    'comisiones',
    `${created} devengadas por C$ ${amount.toFixed(2)} sobre lo cobrado`,
  );

  // ─── Autorizar, liquidar y pagar a Ana ────────────────────────────────────

  const ana = staff.byKey.get('ana');
  let settlementPaid = false;

  if (ana && created > 0) {
    // **El rango de aprobación va sobre `calculated_at`, no sobre la fecha de la
    // venta.** El barrido acaba de correr, así que todo lo devengado lleva la
    // fecha de hoy: aprobar "la primera quincena" no encuentra nada, aunque las
    // ventas sean de hace tres semanas. Es coherente —una comisión se aprueba
    // cuando se calculó— y hay que saberlo para no buscar el error en otro sitio.
    const day = daysAgo(ctx.timezone, 0);
    // El barrido se acaba de correr, así que lo devengado lleva la fecha de hoy
    // aunque cubra ventas de hace tres semanas.

    try {
      await settlements.approve(
        ctx.scope,
        {
          storeUuid: ctx.storeUuid,
          employeeUuid: ana.employeeUuid,
          from: day,
          to: day,
        },
        ctx.ownerUserId,
      );

      const settlementUuid = requireUuid(
        await settlements.createSettlement(
          ctx.scope,
          {
            storeUuid: ctx.storeUuid,
            employeeUuid: ana.employeeUuid,
            from: day,
            to: day,
            notes: 'Comisiones del mes, cerradas y pagadas.',
          },
          ctx.ownerUserId,
        ),
        'liquidación de Ana',
      );

      // Por transferencia y no en efectivo a propósito: pagar en efectivo exige
      // una caja abierta, y a esta altura de la siembra todos los turnos del mes
      // están cerrados. Es el guard correcto del servicio, no un estorbo.
      const transfer = await ctx.dataSource
        .getRepository(PaymentMethod)
        .findOneOrFail({ where: { storeId: ctx.storeId, code: 'TRANSFER' } });

      await settlements.paySettlement(
        ctx.scope,
        {
          storeUuid: ctx.storeUuid,
          uuid: settlementUuid,
          paymentMethodUuid: transfer.uuid,
          reference: 'TRANSF-90114',
        },
        ctx.ownerUserId,
      );

      settlementPaid = true;
      ctx.log('comisiones', 'liquidación de Ana pagada por transferencia');
    } catch (error) {
      // Si Ana no vendió nada en la primera quincena no hay nada que aprobar, y
      // eso no es un fallo de la siembra: se dice y se sigue.
      ctx.log(
        'comisiones',
        `sin liquidación: ${error instanceof Error ? error.message : 'motivo desconocido'}`,
      );
    }
  }

  const entries = await ctx.dataSource.query<{ total: string }[]>(
    `SELECT count(*)::text AS total FROM commission_entries WHERE store_id = $1`,
    [ctx.storeId],
  );

  return {
    accrued: created,
    entries: Number(entries[0]?.total ?? 0),
    settlementPaid,
  };
};
