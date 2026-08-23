import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { CashMovementType, CashSessionStatus } from '../../utils/enums';
import { CashMovement } from '../entities/cash-movement.entity';
import { CashRegister } from '../entities/cash-register.entity';
import { CashRegisterSession } from '../entities/cash-register-session.entity';
import { CashSessionsPaginated } from '../models/cash-registers';
import { CashSessionSummary } from '../models/cash-session-summary';
import {
  CloseCashSessionInput,
  OpenCashSessionInput,
  RegisterCashMovementInput,
} from '../dto/cash-session.input';
import { FetchCashSessionsArgs } from '../dto/fetch-cash-sessions.args';

/** Fila cruda de las sumas del arqueo. */
type Row = Record<string, string | null>;

/** Lo que hay —o debería haber— en la gaveta. */
interface DrawerTotals {
  opening: number;
  cashSales: number;
  creditPayments: number;
  deposits: number;
  withdrawals: number;
  refunds: number;
  adjustments: number;
  expected: number;
}

/** Lo que se registró en el turno sin tocar la gaveta. */
interface OffDrawerTotals {
  cardSales: number;
  transferSales: number;
  creditSales: number;
  saleCount: number;
}

/**
 * El turno de caja.
 *
 * Una sesión es **un turno de un cajero en una caja**, no un día: si la tienda
 * tiene dos turnos, el día tiene dos sesiones. Ver docs/cash-register.md.
 *
 * Este servicio es el que hace cumplir las reglas que descuadran la caja si se
 * tratan mal:
 *
 * - **No se puede vender sin caja abierta.** Esas ventas quedarían fuera de
 *   todo arqueo y de todo corte.
 * - **El arqueo cuenta solo efectivo.** La tarjeta y la transferencia se
 *   muestran en el cierre pero no se cuentan: no tocan la gaveta.
 * - **La venta fiada no entra a caja; el abono sí**, aunque no sea una venta
 *   de ese turno.
 * - **Se puede cerrar con diferencia, pero exige nota.** Bloquear el cierre
 *   deja al cajero atrapado a las diez de la noche; no registrar nada vuelve
 *   invisibles los faltantes.
 */
@Injectable()
export class CashSessionsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(CashRegisterSession)
    private readonly sessionRepo: Repository<CashRegisterSession>,
    @InjectRepository(CashRegister)
    private readonly registerRepo: Repository<CashRegister>,
  ) {}

  // ─── Consulta ─────────────────────────────────────────────────────────────

  /**
   * El turno abierto del cajero, si lo hay.
   *
   * Con `cash_session_per_user` encendido cada quien abre y cierra el suyo, así
   * que se busca el que abrió esta persona. Con la caja compartida se toma el
   * turno abierto de la caja, sea de quien sea: ahí lo que se pierde no es la
   * trazabilidad —cada movimiento guarda quién lo hizo— sino el conteo físico
   * por persona.
   */
  async currentSession(
    scope: TenantScope,
    userId: number,
    branchUuid?: string,
  ): Promise<CashRegisterSession | null> {
    const sessions = await this.sessionRepo.find({
      where: {
        status: CashSessionStatus.OPEN,
        cashRegister: {
          storeId: In(scope.effectiveStoreIds),
          ...(branchUuid && { storeBranch: { uuid: branchUuid } }),
        },
      },
      relations: {
        cashRegister: { storeBranch: true },
        openedByUser: true,
      },
      order: { openedAt: 'DESC' },
    });

    if (!sessions.length) return null;

    const perUser = await this.sessionPerUser(scope);
    if (!perUser) return sessions[0];

    // Los dos lados se convierten a número. `opened_by` es `bigint` y TypeORM
    // lo entrega como texto, y el `id` del usuario validado viene del mismo
    // sitio: comparar con `===` sin convertir da siempre falso, y el cajero
    // veía "la caja está cerrada" con su turno abierto delante.
    return sessions.find((s) => Number(s.openedBy) === Number(userId)) ?? null;
  }

  /** El arqueo del turno: lo que debería haber en la gaveta, y lo que no. */
  async summary(
    scope: TenantScope,
    sessionUuid: string,
  ): Promise<CashSessionSummary> {
    const session = await this.findOwned(scope, sessionUuid);
    return this.buildSummary(this.dataSource.manager, session);
  }

  /**
   * El libro de movimientos del turno, en orden de ocurrencia.
   *
   * En orden ascendente y no descendente: la gaveta se lee como un libro, desde
   * el fondo inicial hacia abajo, y así cada fila explica la siguiente. Puesto
   * al revés hay que leerlo de abajo hacia arriba para entender de dónde salió
   * el saldo.
   *
   * `CLOSING` entra en la lista aunque no cuente para el esperado: es el
   * asiento de la diferencia y quien revisa un turno cerrado lo busca.
   */
  async movements(
    scope: TenantScope,
    sessionUuid: string,
  ): Promise<CashMovement[]> {
    const session = await this.findOwned(scope, sessionUuid);
    return this.dataSource.getRepository(CashMovement).find({
      where: { cashSessionId: session.id },
      relations: { createdByUser: true },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }

  /**
   * El historial de turnos.
   *
   * Se filtra por la **apertura** y no por el cierre, que es la convención de
   * día comercial del documento de caja: el turno que abre a las seis de la
   * tarde y cierra a la una de la madrugada es del día en que abrió.
   */
  async findAll(
    scope: TenantScope,
    args: FetchCashSessionsArgs,
  ): Promise<CashSessionsPaginated> {
    const { page, take, branchUuid, status, from, to } = args;
    const skip = (page - 1) * take;

    const query = this.sessionRepo
      .createQueryBuilder('session')
      .innerJoinAndSelect('session.cashRegister', 'register')
      .leftJoinAndSelect('register.storeBranch', 'branch')
      .leftJoinAndSelect('session.openedByUser', 'openedBy')
      .leftJoinAndSelect('session.closedByUser', 'closedBy')
      .where('register.store_id IN (:...storeIds)', {
        storeIds: scope.effectiveStoreIds,
      });

    if (branchUuid) {
      query.andWhere('branch.uuid = :branchUuid', { branchUuid });
    }
    if (status) {
      query.andWhere('session.status = :status', { status });
    }
    if (from) {
      query.andWhere('session.opened_at >= :from', { from });
    }
    if (to) {
      // El `to` que manda la pantalla es un día, y un día incluye su noche: se
      // compara contra el inicio del siguiente para no perder los turnos que
      // abrieron después del mediodía.
      query.andWhere("session.opened_at < (:to::date + interval '1 day')", {
        to,
      });
    }

    const [data, total] = await query
      .orderBy('session.opened_at', 'DESC')
      .skip(skip)
      .take(take)
      .getManyAndCount();

    const lastPage = Math.ceil(total / take) || 1;
    return {
      data,
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /**
   * Busca un turno de caja individual por su UUID, validando el acceso de tienda.
   */
  async findOne(
    scope: TenantScope,
    uuid: string,
  ): Promise<CashRegisterSession> {
    const session = await this.sessionRepo.findOne({
      where: { uuid, cashRegister: { storeId: In(scope.effectiveStoreIds) } },
      relations: {
        cashRegister: { storeBranch: true },
        openedByUser: true,
        closedByUser: true,
      },
    });
    if (!session) throw new NotFoundException(`Turno ${uuid} no encontrado`);
    return session;
  }

  // ─── Apertura ─────────────────────────────────────────────────────────────

  /**
   * Abre el turno contando el fondo.
   *
   * El índice único parcial del esquema —una sola sesión `OPEN` por caja— es la
   * red de verdad: si dos terminales abren la misma caja a la vez, la segunda
   * choca contra la base y no contra una comprobación que se pudo colar.
   */
  async open(
    scope: TenantScope,
    userId: number,
    input: OpenCashSessionInput,
  ): Promise<CashRegisterSession> {
    const register = await this.registerRepo.findOne({
      where: {
        uuid: input.cashRegisterUuid,
        storeId: In(scope.effectiveStoreIds),
      },
      relations: { storeBranch: true },
    });
    if (!register) {
      throw new NotFoundException(
        `Caja ${input.cashRegisterUuid} no encontrada`,
      );
    }
    if (!register.isActive) {
      throw new BadRequestException(
        `La caja ${register.name} está desactivada. Activala en configuración antes de abrir turno.`,
      );
    }
    if (input.openingAmount < 0) {
      throw new BadRequestException('El fondo inicial no puede ser negativo.');
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        const session = await manager.save(
          manager.create(CashRegisterSession, {
            uuid: uuidv4(),
            cashRegisterId: register.id,
            openedBy: userId,
            status: CashSessionStatus.OPEN,
            openingAmount: input.openingAmount,
            openedAt: new Date(),
          }),
        );

        // El fondo también deja movimiento. Así la gaveta se explica leyendo
        // una sola tabla de principio a fin, sin tener que acordarse de sumarle
        // aparte el monto de apertura.
        await manager.save(
          manager.create(CashMovement, {
            uuid: uuidv4(),
            cashSessionId: session.id,
            movementType: CashMovementType.OPENING,
            amount: input.openingAmount,
            description: 'Fondo inicial del turno',
            createdBy: userId,
          }),
        );

        // Se relee con sus relaciones: `save` devuelve solo las columnas, y
        // `cashRegister` no es nulable en el esquema de GraphQL. Sin esto la
        // caja se abre de verdad pero la respuesta falla, y el cajero ve un
        // error sobre un turno que sí quedó abierto.
        return manager.findOneOrFail(CashRegisterSession, {
          where: { id: session.id },
          relations: {
            cashRegister: { storeBranch: true },
            openedByUser: true,
          },
        });
      });
    } catch (error) {
      // 23505 es la violación del índice único parcial de sesión abierta.
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException(
          `La caja ${register.name} ya tiene un turno abierto. Cerralo antes de abrir otro.`,
        );
      }
      throw error;
    }
  }

  // ─── Movimientos ──────────────────────────────────────────────────────────

  /**
   * Retiro o ingreso de cambio.
   *
   * **Los retiros son del dueño.** Es dinero saliendo sin contrapartida; que un
   * vendedor pueda sacarlo es la puerta de atrás del sistema. El ingreso de
   * cambio lo puede hacer cualquiera: entra plata, no sale.
   */
  async registerMovement(
    scope: TenantScope,
    userId: number,
    isOwner: boolean,
    input: RegisterCashMovementInput,
  ): Promise<CashMovement> {
    if (input.amount <= 0) {
      throw new BadRequestException('El monto tiene que ser mayor que cero.');
    }
    if (input.movementType === CashMovementType.WITHDRAWAL && !isOwner) {
      throw new ForbiddenException(
        'Solo el dueño puede retirar dinero de la caja.',
      );
    }
    if (
      input.movementType !== CashMovementType.WITHDRAWAL &&
      input.movementType !== CashMovementType.DEPOSIT
    ) {
      throw new BadRequestException(
        'Por aquí solo entran retiros e ingresos de cambio. Las ventas y los abonos los registra su propia operación.',
      );
    }

    const session = await this.findOwned(scope, input.cashSessionUuid);
    this.assertOpen(session);

    return this.dataSource.transaction(async (manager) => {
      if (input.movementType === CashMovementType.WITHDRAWAL) {
        await this.assertDrawerHas(manager, session.id, input.amount);
      }

      return manager.save(
        manager.create(CashMovement, {
          uuid: uuidv4(),
          cashSessionId: session.id,
          movementType: input.movementType,
          amount: input.amount,
          description: input.reason,
          createdBy: userId,
        }),
      );
    });
  }

  /**
   * Asienta en caja el efectivo de una venta.
   *
   * Lo llama el cobro dentro de **su** transacción: un movimiento de caja que
   * se confirma cuando la venta se cayó es dinero que aparece de la nada.
   */
  async postSaleCash(
    manager: EntityManager,
    input: {
      cashSessionId: number;
      salePaymentId: number;
      amount: number;
      userId: number;
      reference: string;
    },
  ): Promise<void> {
    await manager.save(
      manager.create(CashMovement, {
        uuid: uuidv4(),
        cashSessionId: input.cashSessionId,
        movementType: CashMovementType.SALE,
        amount: input.amount,
        salePaymentId: input.salePaymentId,
        reference: input.reference,
        createdBy: input.userId,
      }),
    );
  }

  // ─── Cierre ───────────────────────────────────────────────────────────────

  /**
   * Cierra el turno con el conteo físico.
   *
   * El esperado lo calcula el servidor, siempre. Aceptarlo del cliente sería
   * dejar que la pantalla decida si la caja cuadró.
   */
  async close(
    scope: TenantScope,
    userId: number,
    isOwner: boolean,
    input: CloseCashSessionInput,
  ): Promise<CashRegisterSession> {
    const session = await this.findOwned(scope, input.cashSessionUuid);
    this.assertOpen(session);

    // Cierra quien abrió, o el dueño. Que un cajero cierre la caja de otro es
    // la vía directa a las discusiones sobre faltantes.
    if (Number(session.openedBy) !== Number(userId) && !isOwner) {
      throw new ForbiddenException(
        'Este turno lo abrió otra persona. Lo cierra quien lo abrió, o el dueño.',
      );
    }
    if (input.countedAmount < 0) {
      throw new BadRequestException('El conteo no puede ser negativo.');
    }

    return this.dataSource.transaction(async (manager) => {
      const { expected } = await this.sumMovements(manager, session.id);
      const difference = Number((input.countedAmount - expected).toFixed(2));

      // Con diferencia la nota es obligatoria: sin ella el faltante queda sin
      // explicación y sin dueño.
      if (difference !== 0 && !input.notes?.trim()) {
        throw new BadRequestException(
          `La caja no cuadró por ${this.formatCordobas(Math.abs(difference))}. Escribí qué pasó para poder cerrar.`,
        );
      }

      await manager.update(CashRegisterSession, session.id, {
        status: CashSessionStatus.CLOSED,
        closedBy: userId,
        closedAt: new Date(),
        expectedAmount: expected,
        countedAmount: input.countedAmount,
        differenceAmount: difference,
        closingNotes: input.notes?.trim() || undefined,
      });

      // El cierre deja su propio movimiento con la diferencia, para que el
      // libro de caja explique por sí solo por qué la gaveta quedó como quedó.
      if (difference !== 0) {
        await manager.save(
          manager.create(CashMovement, {
            uuid: uuidv4(),
            cashSessionId: session.id,
            movementType: CashMovementType.CLOSING,
            amount: difference,
            description: input.notes?.trim(),
            createdBy: userId,
          }),
        );
      }

      return manager.findOneOrFail(CashRegisterSession, {
        where: { id: session.id },
        relations: {
          cashRegister: { storeBranch: true },
          openedByUser: true,
          closedByUser: true,
        },
      });
    });
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  /**
   * Exige un turno abierto y lo devuelve.
   *
   * Lo usa el cobro. Es la regla que no se puede saltar: sin caja abierta no se
   * vende.
   */
  async requireOpenSession(
    scope: TenantScope,
    userId: number,
    branchUuid?: string,
  ): Promise<CashRegisterSession> {
    const session = await this.currentSession(scope, userId, branchUuid);
    if (!session) {
      throw new BadRequestException(
        'No hay una caja abierta. Abrí el turno contando el fondo antes de vender.',
      );
    }
    return session;
  }

  private assertOpen(session: CashRegisterSession): void {
    if (session.status !== CashSessionStatus.OPEN) {
      throw new BadRequestException('Ese turno ya está cerrado.');
    }
  }

  /** La sesión, verificando que su caja sea de una tienda del alcance. */
  private async findOwned(
    scope: TenantScope,
    uuid: string,
  ): Promise<CashRegisterSession> {
    const session = await this.sessionRepo.findOne({
      where: { uuid, cashRegister: { storeId: In(scope.effectiveStoreIds) } },
      relations: { cashRegister: { storeBranch: true }, openedByUser: true },
    });
    if (!session) throw new NotFoundException(`Turno ${uuid} no encontrado`);
    return session;
  }

  /**
   * Suma la gaveta a partir del libro de movimientos.
   *
   * Se calcula desde `cash_movements` y no desde las ventas a propósito: la
   * gaveta es un libro de entradas y salidas, y hay entradas que no son venta
   * —abonos, ingresos de cambio— y ventas que no son entrada —la fiada, la
   * tarjeta—. Sumar ventas daría otro número, y sería el equivocado.
   *
   * Convención de signo: `OPENING`, `SALE`, `CREDIT_PAYMENT` y `DEPOSIT` entran
   * positivos; `REFUND` y `WITHDRAWAL` se guardan positivos y se restan;
   * `ADJUSTMENT` se guarda con su signo. `CLOSING` no cuenta: es el asiento de
   * la diferencia, no dinero que se movió.
   */
  /**
   * Comprueba que en la gaveta haya lo que se quiere sacar.
   *
   * Público y no una comprobación privada del retiro porque **hay dos formas de
   * sacar efectivo**: el retiro del dueño y la devolución a un cliente. La regla
   * es la misma —de una gaveta no sale más de lo que tiene— y tenerla en un solo
   * sitio es lo que evita que la segunda se olvide. Se olvidó: la devolución de
   * venta nació sin ella y la prueba la pilló entregando 2 108 córdobas de un
   * fondo de 1 000.
   *
   * Recibe el `manager` para correr **dentro** de la transacción de quien
   * pregunta: comprobar fuera y escribir después deja hueco para que otra
   * petición saque el mismo dinero en el medio.
   */
  async assertDrawerHas(
    manager: EntityManager,
    sessionId: number,
    amount: number,
  ): Promise<void> {
    const { expected } = await this.sumMovements(manager, sessionId);
    if (amount > expected) {
      throw new BadRequestException(
        `No se puede sacar más de lo que hay: en la gaveta debería haber ${this.formatCordobas(expected)}.`,
      );
    }
  }

  private async sumMovements(
    manager: EntityManager,
    sessionId: number,
  ): Promise<DrawerTotals> {
    const [row] = await manager.query<Row[]>(
      `
      SELECT
        coalesce(sum(amount) FILTER (WHERE movement_type = 'OPENING'), 0)        AS opening,
        coalesce(sum(amount) FILTER (WHERE movement_type = 'SALE'), 0)           AS cash_sales,
        coalesce(sum(amount) FILTER (WHERE movement_type = 'CREDIT_PAYMENT'), 0) AS credit_payments,
        coalesce(sum(amount) FILTER (WHERE movement_type = 'DEPOSIT'), 0)        AS deposits,
        coalesce(sum(amount) FILTER (WHERE movement_type = 'WITHDRAWAL'), 0)     AS withdrawals,
        coalesce(sum(amount) FILTER (WHERE movement_type = 'REFUND'), 0)         AS refunds,
        coalesce(sum(amount) FILTER (WHERE movement_type = 'ADJUSTMENT'), 0)     AS adjustments
        FROM cash_movements
       WHERE cash_session_id = $1
      `,
      [sessionId],
    );

    const opening = Number(row.opening);
    const cashSales = Number(row.cash_sales);
    const creditPayments = Number(row.credit_payments);
    const deposits = Number(row.deposits);
    const withdrawals = Number(row.withdrawals);
    const refunds = Number(row.refunds);
    const adjustments = Number(row.adjustments);

    return {
      opening,
      cashSales,
      creditPayments,
      deposits,
      withdrawals,
      refunds,
      adjustments,
      expected: Number(
        (
          opening +
          cashSales +
          creditPayments +
          deposits +
          adjustments -
          withdrawals -
          refunds
        ).toFixed(2),
      ),
    };
  }

  /** El arqueo completo: la gaveta, y aparte lo que no está en ella. */
  private async buildSummary(
    manager: EntityManager,
    session: CashRegisterSession,
  ): Promise<CashSessionSummary> {
    const [drawer, offDrawer] = await Promise.all([
      this.sumMovements(manager, session.id),
      this.sumOffDrawer(manager, session.id),
    ]);

    return {
      sessionUuid: session.uuid,
      status: session.status,
      openedAt: session.openedAt,
      openedByName: this.userName(session),
      cashRegisterName: session.cashRegister?.name ?? '',
      branchName: session.cashRegister?.storeBranch?.name ?? '',
      openingAmount: drawer.opening,
      cashSales: drawer.cashSales,
      creditPayments: drawer.creditPayments,
      deposits: drawer.deposits,
      withdrawals: drawer.withdrawals,
      refunds: drawer.refunds,
      adjustments: drawer.adjustments,
      expectedAmount: drawer.expected,
      cardSales: offDrawer.cardSales,
      transferSales: offDrawer.transferSales,
      creditSales: offDrawer.creditSales,
      saleCount: offDrawer.saleCount,
    };
  }

  /**
   * Lo que se registró en el turno pero no está en la gaveta.
   *
   * Sale de las ventas del turno —de ahí `sales.cash_session_id`— y no de los
   * movimientos de caja, porque la tarjeta y la transferencia justamente no
   * generan movimiento: no tocan el efectivo.
   */
  private async sumOffDrawer(
    manager: EntityManager,
    sessionId: number,
  ): Promise<OffDrawerTotals> {
    const [payments] = await manager.query<Row[]>(
      `
      SELECT
        coalesce(sum(p.amount) FILTER (WHERE pm.type = 'CARD'), 0)           AS card_sales,
        coalesce(sum(p.amount) FILTER (WHERE pm.type = 'BANK_TRANSFER'), 0)  AS transfer_sales
        FROM sale_payments p
        JOIN sales s            ON s.id  = p.sale_id
        JOIN payment_methods pm ON pm.id = p.payment_method_id
       WHERE s.cash_session_id = $1
         AND p.status = 'COMPLETED'
      `,
      [sessionId],
    );

    const [sales] = await manager.query<Row[]>(
      `
      SELECT coalesce(sum(credit_amount), 0) AS credit_sales,
             count(*)                        AS sale_count
        FROM sales
       WHERE cash_session_id = $1
         AND status NOT IN ('CANCELLED','DRAFT')
      `,
      [sessionId],
    );

    return {
      cardSales: Number(payments.card_sales),
      transferSales: Number(payments.transfer_sales),
      creditSales: Number(sales.credit_sales),
      saleCount: Number(sales.sale_count),
    };
  }

  /**
   * `store_settings.cash_session_per_user` de la tienda del alcance.
   *
   * `bool_and` con varias tiendas devuelve `true` solo si todas lo tienen
   * encendido: ante la duda se cae del lado estricto, que es el que hace que
   * cada quien cierre su propia caja.
   */
  private async sessionPerUser(scope: TenantScope): Promise<boolean> {
    const [row] = await this.dataSource.query<
      Array<{ per_user: boolean | null }>
    >(
      `SELECT coalesce(bool_and(cash_session_per_user), true) AS per_user
         FROM store_settings
        WHERE store_id = ANY($1::bigint[])`,
      [scope.effectiveStoreIds],
    );
    return row?.per_user !== false;
  }

  private userName(session: CashRegisterSession): string {
    const user = session.openedByUser;
    if (!user) return '';
    return (
      [user.firstname, user.lastname].filter(Boolean).join(' ').trim() ||
      user.email
    );
  }

  private formatCordobas(value: number): string {
    return `C$ ${value.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}
