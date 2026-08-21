import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { CommissionStatus } from '../../utils/enums';

type Row = Record<string, string | null>;

/** Céntimos: dos `numeric(15,2)` se comparan en enteros, nunca en flotantes. */
const cents = (value: number): number => Math.round(value * 100);
const money = (value: string | null): number => Number(value ?? 0);
const round = (value: number): number => Math.round(value * 100) / 100;

/** Lo que el barrido hizo con un empleado. */
export interface AccrualOutcome {
  employeeUuid: string;
  employeeName: string;
  /** Asientos de comisión nuevos que se crearon. */
  created: number;
  /** Ajustes en negativo: devoluciones o cobros revertidos. */
  clawbacks: number;
  /** Ventas que se revisaron y no movieron nada. */
  unchanged: number;
  /** El importe neto devengado en este barrido. */
  amount: number;
}

/**
 * El motor de comisiones.
 *
 * ## Cuándo se gana una comisión
 *
 * **Al cobrar, no al vender.** Una venta al fiado no devenga nada el día que se
 * emite: la comisión se gana a medida que el cliente abona, en proporción a lo
 * cobrado. Si nunca paga, la comisión es cero.
 *
 * Es la decisión con más plata en juego de todo el sistema y se tomó así porque
 * protege al negocio: pagar comisión sobre una venta al fiado que no se cobra
 * significa pagar dos veces —una al vendedor y otra al perder la mercadería—. El
 * vendedor cobra más tarde, pero cobra sobre plata que existe.
 *
 * ## Cómo se calcula sin poder equivocarse dos veces
 *
 * Un asiento de comisión **nunca se modifica**. Cada barrido calcula, para cada
 * venta y cada vendedor, cuánto *debería* estar devengado; le resta lo que ya
 * está devengado; y si hay diferencia, escribe un asiento nuevo por esa
 * diferencia.
 *
 * ```
 *   Venta al fiado 10 000, comisión 5 %
 *
 *   Al vender          objetivo 0     devengado 0     → no escribe nada
 *   Abona 4 000        objetivo 200   devengado 0     → asiento de +200
 *   Abona 6 000        objetivo 500   devengado 200   → asiento de +300
 *   Devuelve 2 000     objetivo 400   devengado 500   → asiento de −100
 * ```
 *
 * Es append-only, igual que un libro contable, y por tres razones:
 *
 * 1. **Un asiento pagado no se puede tocar.** Si el motor actualizara la fila,
 *    un cobro posterior cambiaría una comisión ya liquidada y la liquidación
 *    impresa dejaría de cuadrar con el sistema.
 * 2. **El barrido es idempetente sin necesitar candados.** Volver a lanzarlo con
 *    los mismos datos calcula la misma diferencia —cero— y no escribe nada.
 * 3. **El historial explica la cifra.** "Ganaste 500" no se puede discutir;
 *    "200 el 3 de agosto y 300 el 19, cuando terminó de pagar" sí se puede
 *    revisar con el vendedor delante.
 *
 * ## A quién se le atribuye la venta
 *
 * `sale_sellers` existe en el esquema, reparte con porcentajes y **el punto de
 * venta no lo escribe nunca**: solo deja `sales.created_by`, que es una cuenta
 * de usuario. Así que el motor mira los dos, en este orden:
 *
 * 1. Si la venta tiene filas en `sale_sellers`, se reparte por su
 *    `allocation_percentage`. Es el caso de una venta a cuatro manos.
 * 2. Si no, se atribuye entera a la persona cuya cuenta cerró la venta, por el
 *    puente `employee_users`.
 *
 * Sin el respaldo, las comisiones no funcionarían en ninguna tienda del sistema
 * —porque nadie etiqueta vendedores— y la pantalla saldría siempre vacía.
 *
 * ## Sobre qué se calcula
 *
 * Sobre el **subtotal**, que es la venta sin impuesto y ya con el descuento
 * aplicado. No sobre el total: pagar comisión sobre el IVA es pagar comisión
 * sobre plata del fisco. Y no sobre el bruto: el descuento lo autorizó el
 * negocio y sale de su margen, no del ajeno.
 *
 * ## Cómo conviven varias reglas
 *
 * **Las de porcentaje se reparten las líneas de la venta**, no se suman sobre la
 * misma base: con "5 % en todo y 8 % en ferretería", el martillo paga 8 % en vez
 * de 5 %, no 13 %. Cada línea se la queda la regla más específica que le
 * aplique. **Los montos fijos y el bono por meta sí se suman**, porque no
 * compiten por una base: "3 % más 10 por venta" es un plan corriente.
 */
@Injectable()
export class CommissionEngineService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Devenga lo que corresponda de las ventas del rango.
   *
   * Va empleado por empleado y cada uno en su propia transacción: si el plan de
   * una persona está mal configurado, no tiene por qué impedir que las
   * comisiones de las otras seis se calculen.
   */
  async accrue(
    scope: TenantScope,
    storeUuid: string,
    from: string,
    to: string,
    userId: number,
  ): Promise<AccrualOutcome[]> {
    const store = await this.storeInfo(scope, storeUuid);

    // El interruptor de comisiones **manda**.
    //
    // Estaba en la tabla y no lo leía nadie: se devengaba igual con la tienda
    // configurada para no comisionar. Un ajuste que no hace nada es peor que no
    // tenerlo, porque quien lo apaga se queda creyendo que apagó algo.
    if (!store.commissionEnabled) {
      throw new BadRequestException(
        'Esta tienda no comisiona. Activá las comisiones en Configuración y volvé a intentar.',
      );
    }

    if (from > to) {
      throw new BadRequestException(
        'La fecha de inicio del rango es posterior a la de fin.',
      );
    }

    const employees: Row[] = await this.dataSource.query(
      `SELECT e.id::text AS id, e.uuid::text AS uuid,
              btrim(e.firstname || ' ' || e.lastname) AS name
         FROM employees e
        WHERE e.store_id = $1 AND e.deleted_at IS NULL
          AND EXISTS (
            SELECT 1 FROM employee_commission_plans ecp
             WHERE ecp.employee_id = e.id AND ecp.is_active = true
          )
        ORDER BY e.lastname, e.firstname`,
      [store.id],
    );

    const outcomes: AccrualOutcome[] = [];
    for (const employee of employees) {
      try {
        const outcome = await this.dataSource.transaction((manager) =>
          this.accrueEmployee(manager, {
            storeId: store.id,
            timezone: store.timezone,
            employeeId: Number(employee.id),
            from,
            to,
            userId,
          }),
        );
        outcomes.push({
          employeeUuid: employee.uuid as string,
          employeeName: employee.name as string,
          ...outcome,
        });
      } catch (error: unknown) {
        outcomes.push({
          employeeUuid: employee.uuid as string,
          employeeName: `${employee.name} — no se pudo: ${
            error instanceof Error ? error.message : 'error desconocido'
          }`,
          created: 0,
          clawbacks: 0,
          unchanged: 0,
          amount: 0,
        });
      }
    }

    return outcomes;
  }

  // ─── Una persona ──────────────────────────────────────────────────────────

  private async accrueEmployee(
    manager: EntityManager,
    ctx: {
      storeId: number;
      timezone: string;
      employeeId: number;
      from: string;
      to: string;
      userId: number;
    },
  ): Promise<{
    created: number;
    clawbacks: number;
    unchanged: number;
    amount: number;
  }> {
    let created = 0;
    let clawbacks = 0;
    let unchanged = 0;
    let amount = 0;

    const sales = await this.salesFor(manager, ctx);

    for (const sale of sales) {
      // Las reglas se resuelven por la fecha de la venta y no por hoy: si el
      // plan del vendedor cambió en septiembre, la venta de agosto se comisiona
      // con el plan que estaba vigente en agosto. Pagarle con el plan nuevo
      // sería cambiarle el trato después del hecho.
      const rules = await this.rulesFor(manager, ctx.employeeId, sale.date);
      if (rules.length === 0) continue;

      // Se calcula la venta entera de una vez y no regla por regla: las reglas
      // de porcentaje **se reparten las líneas** en vez de sumarse sobre la
      // misma base, y eso solo se puede decidir mirándolas juntas.
      const computed = await this.commissionsFor(manager, sale, rules);

      for (const rule of rules) {
        const full = computed.get(rule.id);
        if (full === undefined) continue;

        // Lo que debería estar devengado: la comisión entera por la parte
        // cobrada de la venta.
        const target = round(full.amount * sale.collectedRatio);
        const accrued = await this.accruedFor(
          manager,
          sale.id,
          ctx.employeeId,
          rule.id,
        );
        const delta = round(target - accrued);

        if (cents(Math.abs(delta)) === 0) {
          unchanged += 1;
          continue;
        }

        await this.writeEntry(manager, {
          storeId: ctx.storeId,
          employeeId: ctx.employeeId,
          saleId: sale.id,
          ruleId: rule.id,
          baseAmount: round(full.base * sale.collectedRatio),
          rate: rule.percentage,
          commissionAmount: delta,
          note:
            delta > 0
              ? `${sale.number}: cobrado ${Math.round(sale.collectedRatio * 100)} % de la venta`
              : `${sale.number}: ajuste por devolución o cobro revertido`,
        });

        if (delta > 0) created += 1;
        else clawbacks += 1;
        amount = round(amount + delta);
      }
    }

    // El bono por meta va aparte: se mide contra lo vendido del período, no
    // contra una venta.
    const bonus = await this.accrueTargetBonus(manager, ctx);
    created += bonus.created;
    amount = round(amount + bonus.amount);

    return { created, clawbacks, unchanged, amount };
  }

  /**
   * Las ventas del rango atribuidas a esta persona, con **cuánto se cobró**.
   *
   * La parte cobrada es la clave de todo el módulo, y se calcula así:
   *
   * - Lo que entró en el mostrador: `paid_total`.
   * - Más lo que el cliente ya abonó de la parte fiada de **esa** venta.
   *
   * Lo segundo no es directo: un abono se hace contra la cuenta del cliente, no
   * contra una venta. Se resuelve con la misma regla FIFO que usa la pantalla de
   * fiado —el abono paga primero el cargo más viejo—, así que lo que sigue
   * abierto de un cargo es su importe menos lo que el saldo actual ya no alcanza
   * a cubrir de los cargos posteriores. Tener **una sola** definición de "cuánto
   * se cobró de esta venta" es lo que evita que el fiado y las comisiones digan
   * cosas distintas.
   */
  private async salesFor(
    manager: EntityManager,
    ctx: {
      storeId: number;
      timezone: string;
      employeeId: number;
      from: string;
      to: string;
    },
  ): Promise<
    Array<{
      id: number;
      number: string;
      date: string;
      base: number;
      total: number;
      collectedRatio: number;
      allocation: number;
    }>
  > {
    const rows: Row[] = await manager.query(
      `
      WITH atribucion AS (
        -- Quien vendio. Primero lo que diga sale_sellers; si no hay nada, la
        -- persona cuya cuenta cerro la venta.
        SELECT s.id AS sale_id, ss.employee_id,
               coalesce(ss.allocation_percentage, 100) AS pct
          FROM sales s
          JOIN sale_sellers ss ON ss.sale_id = s.id
         WHERE s.store_id = $1
        UNION ALL
        SELECT s.id, eu.employee_id, 100
          FROM sales s
          JOIN employee_users eu ON eu.user_id = s.created_by
         WHERE s.store_id = $1
           AND NOT EXISTS (SELECT 1 FROM sale_sellers x WHERE x.sale_id = s.id)
      ),
      -- Lo que sigue abierto de cada cargo al fiado, por FIFO.
      abierto AS (
        SELECT t.sale_id,
               greatest(0, least(t.amount,
                 acc.current_balance - coalesce((
                   SELECT sum(n.amount) FROM customer_credit_transactions n
                    WHERE n.credit_account_id = t.credit_account_id
                      AND n.transaction_type = 'CHARGE'
                      AND (n.created_at, n.id) > (t.created_at, t.id)
                 ), 0))) AS pendiente
          FROM customer_credit_transactions t
          JOIN customer_credit_accounts acc ON acc.id = t.credit_account_id
         WHERE t.transaction_type = 'CHARGE' AND t.sale_id IS NOT NULL
      )
      SELECT s.id::text AS id, s.sale_number,
             (coalesce(s.completed_at, s.created_at) AT TIME ZONE $3)::date::text
               AS entry_date,
             s.subtotal, s.total, s.paid_total, s.credit_amount,
             a.pct,
             coalesce(ab.pendiente, 0) AS pendiente,
             coalesce(dev.monto, 0) AS devuelto
        FROM sales s
        JOIN atribucion a ON a.sale_id = s.id
        LEFT JOIN abierto ab ON ab.sale_id = s.id
        LEFT JOIN LATERAL (
          SELECT sum(r.subtotal) AS monto FROM sale_returns r
           WHERE r.sale_id = s.id AND r.status = 'COMPLETED'
        ) dev ON true
       WHERE s.store_id = $1
         AND a.employee_id = $2
         AND s.status NOT IN ('DRAFT', 'CANCELLED')
         AND (coalesce(s.completed_at, s.created_at) AT TIME ZONE $3)::date
               BETWEEN $4::date AND $5::date
       ORDER BY s.id
      `,
      [ctx.storeId, ctx.employeeId, ctx.timezone, ctx.from, ctx.to],
    );

    return rows.map((row) => {
      const total = money(row.total);
      const credit = money(row.credit_amount);
      const pending = money(row.pendiente);
      const paid = money(row.paid_total);
      const allocation = money(row.pct) / 100;

      // La devolución baja la base a comisionar: lo devuelto no se vendió.
      const base = Math.max(
        0,
        (money(row.subtotal) - money(row.devuelto)) * allocation,
      );

      // Cobrado = lo del mostrador + la parte del fiado que ya no está abierta.
      const collected = paid + (credit - pending);
      const ratio =
        total <= 0 ? 0 : Math.min(1, Math.max(0, collected / total));

      return {
        id: Number(row.id),
        number: row.sale_number as string,
        date: row.entry_date as string,
        base,
        total,
        collectedRatio: ratio,
        allocation,
      };
    });
  }

  /**
   * Las reglas vigentes para esa persona en esa fecha.
   *
   * Ordenadas de más específica a menos: primero la de un producto concreto,
   * después la de una categoría, y al final la que aplica a toda la venta. Con
   * `priority` por delante, porque es el desempate que la tienda controla.
   */
  private async rulesFor(
    manager: EntityManager,
    employeeId: number,
    date: string,
  ): Promise<
    Array<{
      id: number;
      type: string;
      percentage: number | null;
      fixedAmount: number | null;
      minimumAmount: number | null;
      targetAmount: number | null;
      variantId: number | null;
      categoryId: number | null;
    }>
  > {
    const rows: Row[] = await manager.query(
      `
      SELECT r.id::text AS id, r.rule_type::text AS rule_type, r.percentage,
             r.fixed_amount, r.minimum_amount, r.target_amount,
             r.product_variant_id::text AS variant_id,
             r.category_id::text AS category_id
        FROM employee_commission_plans ecp
        JOIN commission_plans p ON p.id = ecp.commission_plan_id
        JOIN commission_rules r ON r.commission_plan_id = p.id
       WHERE ecp.employee_id = $1
         AND ecp.is_active = true
         AND p.is_active = true
         AND r.is_active = true
         AND ecp.valid_from <= $2::date
         AND (ecp.valid_to IS NULL OR ecp.valid_to >= $2::date)
         -- El bono por meta no se calcula por venta.
         AND r.rule_type <> 'TARGET_BONUS'
       ORDER BY r.priority DESC,
                (r.product_variant_id IS NOT NULL) DESC,
                (r.category_id IS NOT NULL) DESC,
                r.id
      `,
      [employeeId, date],
    );

    return rows.map((row) => ({
      id: Number(row.id),
      type: row.rule_type as string,
      percentage: row.percentage === null ? null : money(row.percentage),
      fixedAmount: row.fixed_amount === null ? null : money(row.fixed_amount),
      minimumAmount:
        row.minimum_amount === null ? null : money(row.minimum_amount),
      targetAmount:
        row.target_amount === null ? null : money(row.target_amount),
      variantId: row.variant_id === null ? null : Number(row.variant_id),
      categoryId: row.category_id === null ? null : Number(row.category_id),
    }));
  }

  /**
   * Lo que cada regla comisiona de una venta, **como si estuviera cobrada
   * entera**. La proporción cobrada la aplica quien llama.
   *
   * ## Las reglas de porcentaje se reparten las líneas
   *
   * Es la decisión menos obvia del módulo. Un plan típico dice "5 % en todo y
   * 8 % en ferretería", y lo que se quiere es que la ferretería pague 8 % **en
   * vez de** 5 %, no 13 %. Así que cada línea de la venta se la queda **una
   * sola** regla de porcentaje: la más específica que le aplique, y a igualdad
   * de especificidad la de mayor prioridad.
   *
   *     Venta: martillo 600 (ferretería) + jabón 400
   *     Reglas: 8 % ferretería, 5 % general
   *
   *     El martillo se lo queda la regla de ferretería → 48
   *     El jabón se lo queda la general                → 20
   *     Total 68, no 118
   *
   * **Los montos fijos y el bono sí se suman**, porque no compiten por una base:
   * "3 % de la venta más 10 córdobas por venta" es un plan corriente y las dos
   * partes tienen que aplicar.
   *
   * ## Las devoluciones bajan la línea que se devolvió
   *
   * No se prorratean sobre toda la venta: `sale_return_items` dice qué producto
   * volvió, así que se descuenta de la línea de ese producto. Devolver el
   * martillo tiene que bajar la comisión de la regla de ferretería, no la del
   * jabón.
   */
  private async commissionsFor(
    manager: EntityManager,
    sale: { id: number; base: number; total: number; allocation: number },
    rules: Array<{
      id: number;
      type: string;
      percentage: number | null;
      fixedAmount: number | null;
      minimumAmount: number | null;
      variantId: number | null;
      categoryId: number | null;
    }>,
  ): Promise<Map<number, { base: number; amount: number }>> {
    const result = new Map<number, { base: number; amount: number }>();

    // Las líneas con su neto —lo vendido menos lo devuelto de ese producto— y
    // con la categoría, que es lo que decide qué regla se las queda.
    const lines: Row[] = await manager.query(
      `
      SELECT i.product_variant_id::text AS variant_id,
             pr.category_id::text AS category_id,
             (i.subtotal - coalesce(dev.monto, 0)) AS neto,
             i.quantity - coalesce(dev.unidades, 0) AS unidades
        FROM sale_items i
        LEFT JOIN product_variants v ON v.id = i.product_variant_id
        LEFT JOIN products pr        ON pr.id = v.product_id
        LEFT JOIN LATERAL (
          SELECT sum(ri.subtotal) AS monto, sum(ri.quantity) AS unidades
            FROM sale_return_items ri
            JOIN sale_returns r ON r.id = ri.return_id
           WHERE ri.sale_item_id = i.id AND r.status = 'COMPLETED'
        ) dev ON true
       WHERE i.sale_id = $1
      `,
      [sale.id],
    );

    // El mínimo es un piso de **venta**, no de comisión: "las ventas de menos de
    // cien no comisionan". Se mide contra la base atribuida a esa persona, así
    // que se decide una vez para toda la venta.
    const applicable = rules.filter(
      (rule) => rule.minimumAmount === null || sale.base >= rule.minimumAmount,
    );

    const percentageRules = applicable.filter((rule) =>
      ['SALE_PERCENTAGE', 'PRODUCT_PERCENTAGE', 'CATEGORY_PERCENTAGE'].includes(
        rule.type,
      ),
    );

    // Las líneas se reparten: `rules` ya llega ordenado de más específica a
    // menos, así que la primera que case es la que se la queda.
    for (const line of lines) {
      const net = money(line.neto);
      if (cents(net) === 0) continue;

      const variantId =
        line.variant_id === null ? null : Number(line.variant_id);
      const categoryId =
        line.category_id === null ? null : Number(line.category_id);

      const winner = percentageRules.find((rule) => {
        if (rule.percentage === null) return false;
        if (rule.type === 'PRODUCT_PERCENTAGE') {
          return rule.variantId !== null && rule.variantId === variantId;
        }
        if (rule.type === 'CATEGORY_PERCENTAGE') {
          return rule.categoryId !== null && rule.categoryId === categoryId;
        }
        return rule.type === 'SALE_PERCENTAGE';
      });
      if (!winner || winner.percentage === null) continue;

      const base = net * sale.allocation;
      const current = result.get(winner.id) ?? { base: 0, amount: 0 };
      result.set(winner.id, {
        base: current.base + base,
        amount: current.amount + (base * winner.percentage) / 100,
      });
    }

    // Los fijos se suman aparte, y se reparten por la atribución: en una venta a
    // medias, medio fijo cada uno. Si no, dos vendedores cobrarían el fijo
    // entero por una sola venta.
    const units = lines.reduce((sum, line) => sum + money(line.unidades), 0);

    for (const rule of applicable) {
      if (rule.type === 'FIXED_PER_SALE' && rule.fixedAmount !== null) {
        result.set(rule.id, {
          base: sale.base,
          amount: rule.fixedAmount * sale.allocation,
        });
      }
      if (rule.type === 'FIXED_PER_ITEM' && rule.fixedAmount !== null) {
        if (units <= 0) continue;
        result.set(rule.id, {
          base: sale.base,
          amount: rule.fixedAmount * units * sale.allocation,
        });
      }
    }

    // El redondeo va al final y una sola vez por regla: redondear cada línea
    // haría que una venta de veinte líneas se desviara varios céntimos.
    for (const [ruleId, value] of result) {
      result.set(ruleId, {
        base: round(value.base),
        amount: round(value.amount),
      });
    }

    return result;
  }

  /** Lo ya devengado de esa venta, esa persona y esa regla. */
  private async accruedFor(
    manager: EntityManager,
    saleId: number,
    employeeId: number,
    ruleId: number,
  ): Promise<number> {
    const [row]: Row[] = await manager.query(
      `SELECT coalesce(sum(commission_amount), 0) AS monto
         FROM commission_entries
        WHERE sale_id = $1 AND employee_id = $2 AND commission_rule_id = $3
          AND status <> 'CANCELLED'`,
      [saleId, employeeId, ruleId],
    );
    return money(row.monto);
  }

  /**
   * El bono por meta del período.
   *
   * Se mide contra lo **cobrado** del período, no contra lo vendido: es la misma
   * regla que el resto del módulo, y sería incoherente premiar por vender al
   * fiado lo que no se paga. El período es el mes de la fecha de fin del rango.
   *
   * Su idempotencia se apoya en un índice único parcial sobre
   * `(tienda, empleado, regla, período)`, así que un segundo barrido no lo
   * duplica ni hace falta comprobarlo antes.
   */
  private async accrueTargetBonus(
    manager: EntityManager,
    ctx: {
      storeId: number;
      timezone: string;
      employeeId: number;
      from: string;
      to: string;
      userId: number;
    },
  ): Promise<{ created: number; amount: number }> {
    const rules: Row[] = await manager.query(
      `SELECT r.id::text AS id, r.target_amount, r.fixed_amount, r.percentage
         FROM employee_commission_plans ecp
         JOIN commission_plans p ON p.id = ecp.commission_plan_id
         JOIN commission_rules r ON r.commission_plan_id = p.id
        WHERE ecp.employee_id = $1
          AND ecp.is_active = true AND p.is_active = true AND r.is_active = true
          AND r.rule_type = 'TARGET_BONUS'
          AND ecp.valid_from <= $2::date
          AND (ecp.valid_to IS NULL OR ecp.valid_to >= $2::date)`,
      [ctx.employeeId, ctx.to],
    );
    if (rules.length === 0) return { created: 0, amount: 0 };

    // El mes que contiene el fin del rango.
    const [period]: Row[] = await manager.query(
      `SELECT date_trunc('month', $1::date)::date::text AS inicio,
              (date_trunc('month', $1::date) + interval '1 month - 1 day')
                ::date::text AS fin`,
      [ctx.to],
    );

    const sales = await this.salesFor(manager, {
      storeId: ctx.storeId,
      timezone: ctx.timezone,
      employeeId: ctx.employeeId,
      from: period.inicio as string,
      to: period.fin as string,
    });

    // Lo cobrado del período: la base atribuida por la proporción cobrada.
    const collected = sales.reduce(
      (sum, sale) => sum + sale.base * sale.collectedRatio,
      0,
    );

    let created = 0;
    let amount = 0;

    for (const rule of rules) {
      const target = money(rule.target_amount);
      if (target <= 0 || collected < target) continue;

      const bonus =
        rule.fixed_amount !== null
          ? money(rule.fixed_amount)
          : rule.percentage !== null
            ? round((collected * money(rule.percentage)) / 100)
            : 0;
      if (cents(bonus) === 0) continue;

      const written = await this.writeEntry(manager, {
        storeId: ctx.storeId,
        employeeId: ctx.employeeId,
        saleId: null,
        ruleId: Number(rule.id),
        baseAmount: round(collected),
        rate: rule.percentage === null ? null : money(rule.percentage),
        commissionAmount: bonus,
        periodStart: period.inicio as string,
        periodEnd: period.fin as string,
        note: `Bono por alcanzar la meta de ${target.toFixed(2)}: cobró ${round(collected).toFixed(2)}`,
      });

      if (written) {
        created += 1;
        amount = round(amount + bonus);
      }
    }

    return { created, amount };
  }

  /**
   * Escribe un asiento de comisión.
   *
   * Devuelve `false` cuando el índice único rechazó el insert —el bono del
   * período ya estaba— y eso no es un error: es el caso normal de volver a
   * barrer un mes.
   */
  private async writeEntry(
    manager: EntityManager,
    input: {
      storeId: number;
      employeeId: number;
      saleId: number | null;
      ruleId: number;
      baseAmount: number;
      rate: number | null;
      commissionAmount: number;
      periodStart?: string;
      periodEnd?: string;
      note: string;
    },
  ): Promise<boolean> {
    const rows: Row[] = await manager.query(
      `INSERT INTO commission_entries
         (uuid, store_id, employee_id, sale_id, commission_rule_id,
          base_amount, rate, commission_amount, status, calculated_at,
          period_start, period_end, notes)
       VALUES ($1, $2, $3, $4, $5, $6::numeric, $7, $8::numeric,
               $9::commission_status, now(), $10::date, $11::date, $12)
       ON CONFLICT (store_id, employee_id, commission_rule_id,
                    period_start, period_end)
         WHERE sale_id IS NULL AND commission_rule_id IS NOT NULL
         DO NOTHING
       RETURNING id`,
      [
        uuidv4(),
        input.storeId,
        input.employeeId,
        input.saleId,
        input.ruleId,
        input.baseAmount,
        input.rate,
        input.commissionAmount,
        CommissionStatus.PENDING,
        input.periodStart ?? null,
        input.periodEnd ?? null,
        input.note,
      ],
    );
    return rows.length > 0;
  }

  private async storeInfo(
    scope: TenantScope,
    storeUuid: string,
  ): Promise<{ id: number; timezone: string; commissionEnabled: boolean }> {
    const [row]: Row[] = await this.dataSource.query(
      `SELECT s.id::text AS id,
              coalesce(s.timezone, 'America/Managua') AS timezone,
              coalesce(cfg.commission_enabled, false)::text AS commission_enabled
         FROM stores s
         LEFT JOIN store_settings cfg ON cfg.store_id = s.id
        WHERE s.uuid = $1 AND s.id = ANY($2::bigint[])`,
      [storeUuid, scope.effectiveStoreIds],
    );
    if (!row) {
      throw new BadRequestException('Esa tienda no existe.');
    }
    return {
      id: Number(row.id),
      timezone: row.timezone as string,
      commissionEnabled: row.commission_enabled === 'true',
    };
  }
}
