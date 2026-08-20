import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Repository,
  FindOptionsWhere,
  Between,
  LessThanOrEqual,
  IsNull,
} from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { ExchangeRate } from '../entities/exchange-rate.entity';
import { Currency } from '../entities/currency.entity';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { FetchExchangeRatesArgs } from '../dto/fetch-exchange-rates.args';
import { RegisterExchangeRateInput } from '../dto/register-exchange-rate.input';
import {
  ResolvedExchangeRate,
  CurrencyConversion,
} from '../models/exchange-rates';
import { ExchangeRateSource } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { TenantScope } from '../../common/tenant/tenant-scope';

@Injectable()
export class ExchangeRatesService {
  constructor(
    @InjectRepository(ExchangeRate)
    private readonly rateRepo: Repository<ExchangeRate>,
    @InjectRepository(Currency)
    private readonly currencyRepo: Repository<Currency>,
    @InjectRepository(Store) private readonly storeRepo: Repository<Store>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
  ) {}

  // ─── Resolución de tasas ────────────────────────────────────────────────────

  /**
   * Devuelve la tasa aplicable a una fecha, buscando en este orden:
   *
   *   1. Tasa propia de la tienda para la fecha exacta.
   *   2. Tasa global (oficial) para la fecha exacta.
   *   3. La más reciente anterior a esa fecha — los bancos centrales no
   *      publican fines de semana ni feriados, así que pedir la tasa de un
   *      domingo es lo normal, no un caso raro.
   *   4. La inversa del par contrario, si existe: registrar NIO→USD no debería
   *      obligar a registrar también USD→NIO.
   *
   * El resultado indica cuál de los cuatro caminos se usó, para que quien
   * factura sepa si le aplicaron la tasa del día o una arrastrada.
   */
  async resolveRate(
    fromCurrencyCode: string,
    toCurrencyCode: string,
    rateDate: string,
    storeUuid?: string,
    source?: ExchangeRateSource,
  ): Promise<ResolvedExchangeRate> {
    const from = fromCurrencyCode.toUpperCase();
    const to = toCurrencyCode.toUpperCase();

    // Convertir una moneda a sí misma siempre vale 1: no requiere registro.
    if (from === to) {
      return {
        fromCurrencyCode: from,
        toCurrencyCode: to,
        rate: 1,
        requestedDate: rateDate,
        effectiveDate: rateDate,
        source: source ?? ExchangeRateSource.OFFICIAL,
        isExactDate: true,
        isInverted: false,
        isStoreRate: false,
      };
    }

    const storeId = storeUuid
      ? await this.resolveStoreId(storeUuid)
      : undefined;

    // Directa: primero la de la tienda, después la global.
    for (const scope of storeId ? [storeId, null] : [null]) {
      const found = await this.findLatestUpTo(
        from,
        to,
        rateDate,
        scope,
        source,
      );
      if (found) {
        return this.toResolved(found, rateDate, false, scope !== null);
      }
    }

    // Inversa del par contrario.
    for (const scope of storeId ? [storeId, null] : [null]) {
      const found = await this.findLatestUpTo(
        to,
        from,
        rateDate,
        scope,
        source,
      );
      if (found) {
        return this.toResolved(found, rateDate, true, scope !== null);
      }
    }

    throw new NotFoundException(
      `No hay tasa de cambio registrada de ${from} a ${to} para el ${rateDate} ni en fechas anteriores`,
    );
  }

  /** Convierte un importe aplicando la tasa vigente en la fecha indicada. */
  async convert(
    amount: number,
    fromCurrencyCode: string,
    toCurrencyCode: string,
    rateDate?: string,
    storeUuid?: string,
  ): Promise<CurrencyConversion> {
    const date = rateDate ?? this.today();
    const appliedRate = await this.resolveRate(
      fromCurrencyCode,
      toCurrencyCode,
      date,
      storeUuid,
    );

    const decimals = await this.decimalsFor(appliedRate.toCurrencyCode);
    const factor = 10 ** decimals;

    return {
      amount,
      convertedAmount: Math.round(amount * appliedRate.rate * factor) / factor,
      appliedRate,
    };
  }

  // ─── Consultas ──────────────────────────────────────────────────────────────

  /** Listado paginado del histórico de tasas. */
  async findAll(args: FetchExchangeRatesArgs) {
    const {
      page,
      take,
      fromCurrencyCode,
      toCurrencyCode,
      storeUuid,
      source,
      dateFrom,
      dateTo,
    } = args;
    const skip = (page - 1) * take;

    const where: FindOptionsWhere<ExchangeRate> = {};
    if (fromCurrencyCode)
      where.fromCurrencyCode = fromCurrencyCode.toUpperCase();
    if (toCurrencyCode) where.toCurrencyCode = toCurrencyCode.toUpperCase();
    if (source) where.source = source;
    if (storeUuid) where.store = { uuid: storeUuid };

    if (dateFrom && dateTo) where.rateDate = Between(dateFrom, dateTo);
    else if (dateTo) where.rateDate = LessThanOrEqual(dateTo);

    const [data, total] = await this.rateRepo.findAndCount({
      where,
      relations: { store: true },
      skip,
      take,
      order: { rateDate: 'DESC', createdAt: 'DESC' },
    });

    const lastPage = Math.ceil(total / take);
    return {
      data: data.map((r) => ({ ...r, rate: Number(r.rate) })),
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /** Monedas activas del catálogo. */
  findAllCurrencies(): Promise<Currency[]> {
    return this.currencyRepo.find({
      where: { isActive: true },
      order: { code: 'ASC' },
    });
  }

  // ─── Registro ───────────────────────────────────────────────────────────────

  /**
   * Registra o actualiza la tasa de un par para una fecha y fuente.
   *
   * Es idempotente por diseño: importar dos veces la publicación del día no
   * debe duplicar filas, y corregir un dato mal tecleado debe sobrescribir.
   */
  async registerRate(
    input: RegisterExchangeRateInput,
    userUuid?: string,
  ): Promise<SuccessResponse> {
    const from = input.fromCurrencyCode.toUpperCase();
    const to = input.toCurrencyCode.toUpperCase();

    if (from === to) {
      throw new BadRequestException(
        'Las monedas de origen y destino deben ser distintas',
      );
    }
    await this.assertCurrencyExists(from);
    await this.assertCurrencyExists(to);

    const source = input.source ?? ExchangeRateSource.OFFICIAL;
    const storeId = input.storeUuid
      ? await this.resolveStoreId(input.storeUuid)
      : null;

    const existing = await this.rateRepo.findOne({
      where: {
        fromCurrencyCode: from,
        toCurrencyCode: to,
        rateDate: input.rateDate,
        source,
        storeId: storeId ?? IsNull(),
      },
    });

    if (existing) {
      existing.rate = input.rate;
      existing.notes = input.notes;
      await this.rateRepo.save(existing);
      return {
        status: 'ok',
        uuid: existing.uuid,
        message: 'Tasa de cambio actualizada',
      };
    }

    const createdBy = userUuid
      ? (await this.userRepo.findOne({ where: { uuid: userUuid } }))?.id
      : undefined;

    const saved = await this.rateRepo.save(
      this.rateRepo.create({
        uuid: uuidv4(),
        storeId: storeId ?? undefined,
        fromCurrencyCode: from,
        toCurrencyCode: to,
        rate: input.rate,
        rateDate: input.rateDate,
        source,
        notes: input.notes,
        createdBy,
      }),
    );

    return {
      status: 'ok',
      uuid: saved.uuid,
      message: 'Tasa de cambio registrada',
    };
  }

  /**
   * Borra una tasa mal registrada.
   *
   * **Solo las de la tienda.** La publicación oficial no es de ningún negocio:
   * si una tienda pudiera borrarla, la quitaría de las demás. Una tasa oficial
   * mal capturada se corrige registrándola otra vez —el alta es idempotente por
   * par, fecha y fuente— y no borrándola.
   *
   * Se borra de verdad y no en blando: una tasa es un dato de referencia, no un
   * hecho contable. Lo que se apoya en ella son los documentos, y esos ya
   * guardan su propio `exchange_rate` congelado en el momento de emitirse.
   */
  async deleteRate(scope: TenantScope, uuid: string): Promise<SuccessResponse> {
    const rate = await this.rateRepo.findOne({ where: { uuid } });
    if (!rate) {
      throw new NotFoundException(`Tasa ${uuid} no encontrada`);
    }
    if (rate.storeId === null || rate.storeId === undefined) {
      throw new BadRequestException(
        'Esa es la tasa oficial publicada y la comparten todas las tiendas. Si está mal, registrala otra vez con el valor correcto: el alta sobrescribe.',
      );
    }
    if (!scope.effectiveStoreIds.includes(Number(rate.storeId))) {
      throw new NotFoundException(`Tasa ${uuid} no encontrada`);
    }

    await this.rateRepo.delete({ id: rate.id });

    return {
      status: 'ok',
      uuid,
      message: `Tasa del ${this.asDateString(rate.rateDate)} eliminada.`,
    };
  }

  // ─── Helpers internos ───────────────────────────────────────────────────────

  /** Tasa más reciente del par cuya fecha no supere la pedida. */
  private findLatestUpTo(
    from: string,
    to: string,
    rateDate: string,
    storeId: number | null,
    source?: ExchangeRateSource,
  ): Promise<ExchangeRate | null> {
    return this.rateRepo.findOne({
      where: {
        fromCurrencyCode: from,
        toCurrencyCode: to,
        rateDate: LessThanOrEqual(rateDate),
        storeId: storeId ?? IsNull(),
        ...(source && { source }),
      },
      order: { rateDate: 'DESC', createdAt: 'DESC' },
    });
  }

  private toResolved(
    entity: ExchangeRate,
    requestedDate: string,
    isInverted: boolean,
    isStoreRate: boolean,
  ): ResolvedExchangeRate {
    // Postgres devuelve numeric como string: sin convertir, el rate saldría
    // como texto por la API y cualquier multiplicación lo concatenaría.
    const raw = Number(entity.rate);
    const effectiveDate = this.asDateString(entity.rateDate);

    return {
      fromCurrencyCode: isInverted
        ? entity.toCurrencyCode
        : entity.fromCurrencyCode,
      toCurrencyCode: isInverted
        ? entity.fromCurrencyCode
        : entity.toCurrencyCode,
      rate: isInverted ? 1 / raw : raw,
      requestedDate,
      effectiveDate,
      source: entity.source,
      isExactDate: effectiveDate === requestedDate,
      isInverted,
      isStoreRate,
    };
  }

  /**
   * Traduce el uuid de tienda a su id interno.
   *
   * Solo comprueba existencia: la autorización la resuelve TenantGuard antes
   * de que la petición llegue aquí, y el alcance verificado se recibe como
   * parámetro. Este método nunca debe usarse con un uuid que no haya pasado
   * por el guard.
   */
  private async resolveStoreId(uuid: string): Promise<number> {
    const store = await this.storeRepo.findOne({ where: { uuid } });
    if (!store) throw new NotFoundException(`Tienda ${uuid} no encontrada`);
    return store.id;
  }

  private async assertCurrencyExists(code: string): Promise<void> {
    const exists = await this.currencyRepo.exists({ where: { code } });
    if (!exists)
      throw new NotFoundException(`La moneda ${code} no está en el catálogo`);
  }

  private async decimalsFor(code: string): Promise<number> {
    const currency = await this.currencyRepo.findOne({ where: { code } });
    return currency?.decimalDigits ?? 2;
  }

  /** Las columnas `date` pueden llegar como Date según el driver. */
  private asDateString(value: string | Date): string {
    return value instanceof Date ? value.toISOString().slice(0, 10) : value;
  }

  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }
}
