import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import config from '../../config';
import { AuditWriterService } from '../../audit/services/audit-writer.service';
import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import * as bcrypt from 'bcrypt';
import { v4 as uuidv4 } from 'uuid';

import { ROLE, RolesService } from '../../roles/services/roles.service';
import { User } from '../../users/entities/user.entity';
import { UserTenant } from '../../users/entities/user-tenant.entity';
import { Plan } from '../../subscriptions/entities/plan.entity';
import { StoreSubscription } from '../../subscriptions/entities/store-subscription.entity';
import { StoreModule as StoreModuleEntity } from '../../subscriptions/entities/store-module.entity';
import { BusinessTypeModule } from '../../subscriptions/entities/business-type-module.entity';
import { PaymentMethod } from '../../sales/entities/payment-method.entity';
import { SuccessResponse } from '../../utils/models/success';
import { inferPersonTypeFromRuc, resolveTaxIdForCreate } from '../../utils/ruc';
import {
  AuditAction,
  FiscalRegime,
  PaymentMethodType,
  StoreStatus,
  SubscriptionStatus,
  UserStatus,
  UserTenantStatus,
} from '../../utils/enums';
import { BusinessType } from '../entities/business-type.entity';
import { Store } from '../entities/store.entity';
import { StoreBranch } from '../entities/store-branch.entity';
import { StoreSetting } from '../entities/store-setting.entity';
import { CreateStoreInput } from '../dto/create-store.input';
import { FetchPlatformStoresArgs } from '../dto/fetch-platform-stores.args';
import {
  PlatformStoreRow,
  PlatformStoresPaginated,
} from '../models/platform-stores';

const BCRYPT_ROUNDS = 12;

/**
 * Moneda con la que arranca una tienda.
 *
 * La columna trae `USD` por defecto —herencia del diagrama original— y el
 * mercado es Nicaragua: sin esto, una pulpería de Managua factura en dólares
 * hasta que alguien lo note.
 */
const DEFAULT_CURRENCY = 'NIO';

/** País fiscal. Mismo motivo: la columna es nullable y nadie la llenaba. */
const DEFAULT_FISCAL_COUNTRY = 'NI';

/** Forma cruda de una fila del listado, tal como vuelve de Postgres. */
interface StoreRow {
  uuid: string;
  name: string;
  legal_name: string | null;
  tax_id: string | null;
  phone: string | null;
  status: StoreStatus;
  tax_enabled: boolean;
  fiscal_regime: FiscalRegime | null;
  business_type_name: string;
  business_type_code: string;
  owner_name: string;
  owner_email: string;
  plan_code: string | null;
  plan_name: string | null;
  subscription_status: SubscriptionStatus | null;
  monthly_price: string | null;
  trial_ends_at: Date | string | null;
  branch_count: string;
  overdue_amount: string | null;
  created_at: Date | string;
}

/**
 * Tiendas vistas desde la plataforma: el cliente de Nicore, no el negocio.
 *
 * Va aparte de `StoresService` porque responde a otra pregunta. Aquel acota por
 * `TenantScope` —"las tiendas de esta membresía"— y este las mira todas. Meter
 * las dos cosas en un servicio obligaría a un `if (esSuperadmin)` dentro del
 * aislamiento multi-tenant, que es justo la condición que un día falla abierta
 * y expone todos los negocios a la vez (docs/plans-and-billing.md, sección 8).
 */
@Injectable()
export class PlatformStoresService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly rolesService: RolesService,
    @Inject(config.KEY)
    private readonly configService: ConfigType<typeof config>,
    private readonly audit: AuditWriterService,
  ) {}

  /**
   * Listado paginado con búsqueda y filtros.
   *
   * Va en SQL y no con el repositorio porque cada fila cruza cinco tablas
   * —tienda, giro, dueño, suscripción y sus cargos vencidos— y el listado del
   * console las muestra todas. Resuelto con `relations` serían cuatro consultas
   * por fila; así es una, y el `LEFT JOIN LATERAL` de la deuda se agrupa sin
   * multiplicar filas.
   *
   * Los `LEFT JOIN` no son casuales: una tienda recién dada de alta puede no
   * tener suscripción todavía, y con `INNER` desaparecería del listado justo
   * cuando hay que ir a cobrarle.
   */
  async findAll(
    args: FetchPlatformStoresArgs,
  ): Promise<PlatformStoresPaginated> {
    const { page, take, search, status, subscriptionStatus, planCode } = args;
    const skip = (page - 1) * take;

    const params: unknown[] = [];
    const conditions: string[] = ['s.deleted_at IS NULL'];

    if (search) {
      params.push(`%${search}%`);
      const p = `$${params.length}`;
      // El correo del dueño entra en la búsqueda porque es lo único que el
      // cliente sabe decir cuando llama: el nombre de su tienda lo escribimos
      // nosotros y casi nunca coincide letra por letra.
      conditions.push(
        `(s.name ILIKE ${p} OR s.legal_name ILIKE ${p} OR u.email ILIKE ${p})`,
      );
    }

    if (status) {
      params.push(status);
      conditions.push(`s.status = $${params.length}`);
    }

    if (subscriptionStatus) {
      params.push(subscriptionStatus);
      conditions.push(`sub.status = $${params.length}`);
    }

    if (planCode) {
      params.push(planCode);
      conditions.push(`p.code = $${params.length}`);
    }

    if (args.businessTypeUuid) {
      params.push(args.businessTypeUuid);
      conditions.push(`bt.uuid = $${params.length}`);
    }

    // Los joins base van aparte del `WHERE` porque el conteo no necesita las
    // subconsultas laterales —contar tiendas no requiere saber cuántas
    // sucursales tiene cada una— y cargarlas ahí sería trabajo tirado.
    const joins = `
        FROM stores s
        JOIN business_types bt ON bt.id = s.business_type_id
        JOIN users_tenants ut ON ut.id = s.user_tenant_id
        JOIN users u ON u.id = ut.user_id
        LEFT JOIN store_subscriptions sub ON sub.store_id = s.id
        LEFT JOIN plans p ON p.id = sub.plan_id`;

    const where = `WHERE ${conditions.join('\n         AND ')}`;

    const countRows: { total: string }[] = await this.dataSource.query(
      `SELECT COUNT(*)::bigint AS total ${joins} ${where}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);

    params.push(take, skip);

    const rows: StoreRow[] = await this.dataSource.query(
      `
      SELECT s.uuid,
             s.name,
             s.legal_name,
             s.tax_id,
             s.phone,
             s.status,
             COALESCE((SELECT cfg.tax_enabled FROM store_settings cfg
                        WHERE cfg.store_id = s.id LIMIT 1), false) AS tax_enabled,
             s.fiscal_regime                           AS fiscal_regime,
             bt.name                                   AS business_type_name,
             bt.code                                   AS business_type_code,
             TRIM(u.firstname || ' ' || u.lastname)    AS owner_name,
             u.email                                   AS owner_email,
             p.code                                    AS plan_code,
             p.name                                    AS plan_name,
             sub.status                                AS subscription_status,
             COALESCE(sub.agreed_price, p.reference_price) AS monthly_price,
             sub.trial_ends_at,
             COALESCE(br.total, 0)                     AS branch_count,
             COALESCE(deuda.monto, 0)                  AS overdue_amount,
             s.created_at
        ${joins}
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::int AS total
            FROM store_branches b
           WHERE b.store_id = s.id AND b.deleted_at IS NULL
        ) br ON TRUE
        LEFT JOIN LATERAL (
          SELECT COALESCE(SUM(c.amount - c.paid_amount), 0) AS monto
            FROM platform_charges c
           WHERE c.store_id = s.id
             AND c.status IN ('PENDING', 'PARTIAL', 'OVERDUE')
             AND c.due_date < CURRENT_DATE
        ) deuda ON TRUE
        ${where}
       ORDER BY s.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}
      `,
      params,
    );

    const lastPage = Math.ceil(total / take) || 1;

    return {
      data: rows.map((r) => this.toRow(r)),
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /** Detalle de una tienda. Misma forma que el listado, una sola fila. */
  async findOne(uuid: string): Promise<PlatformStoreRow> {
    const rows: StoreRow[] = await this.dataSource.query(
      `
      SELECT s.uuid,
             s.name,
             s.legal_name,
             s.tax_id,
             s.phone,
             s.status,
             COALESCE((SELECT cfg.tax_enabled FROM store_settings cfg
                        WHERE cfg.store_id = s.id LIMIT 1), false) AS tax_enabled,
             s.fiscal_regime                           AS fiscal_regime,
             bt.name                                   AS business_type_name,
             bt.code                                   AS business_type_code,
             TRIM(u.firstname || ' ' || u.lastname)    AS owner_name,
             u.email                                   AS owner_email,
             p.code                                    AS plan_code,
             p.name                                    AS plan_name,
             sub.status                                AS subscription_status,
             COALESCE(sub.agreed_price, p.reference_price) AS monthly_price,
             sub.trial_ends_at,
             (SELECT COUNT(*)::int FROM store_branches b
               WHERE b.store_id = s.id AND b.deleted_at IS NULL) AS branch_count,
             (SELECT COALESCE(SUM(c.amount - c.paid_amount), 0)
                FROM platform_charges c
               WHERE c.store_id = s.id
                 AND c.status IN ('PENDING', 'PARTIAL', 'OVERDUE')
                 AND c.due_date < CURRENT_DATE)          AS overdue_amount,
             s.created_at
        FROM stores s
        JOIN business_types bt ON bt.id = s.business_type_id
        JOIN users_tenants ut ON ut.id = s.user_tenant_id
        JOIN users u ON u.id = ut.user_id
        LEFT JOIN store_subscriptions sub ON sub.store_id = s.id
        LEFT JOIN plans p ON p.id = sub.plan_id
       WHERE s.uuid = $1 AND s.deleted_at IS NULL
      `,
      [uuid],
    );

    const row = rows[0];
    if (!row) throw new NotFoundException(`Tienda ${uuid} no encontrada`);
    return this.toRow(row);
  }

  /**
   * Da de alta una tienda completa: dueño, tienda, sucursal, ajustes,
   * suscripción y los módulos de su giro.
   *
   * Todo en **una transacción**, y no por prolijidad: una tienda sin sucursal
   * no puede abrir caja, y una sin suscripción no aparece en cobranza. Si el
   * alta se partiera y fallara a mitad, quedaría una cuenta que el cliente ve
   * pero no puede usar, y nadie se entera hasta que llama.
   */
  async create(
    input: CreateStoreInput,
    createdByUserId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const email = input.ownerEmail.toLowerCase();
    // Falla antes de abrir la transacción: no hay nada que deshacer.
    const taxId = resolveTaxIdForCreate(input.taxId);

    return this.dataSource.transaction(async (manager) => {
      const existing = await manager.getRepository(User).findOne({
        where: { email },
        withDeleted: true,
      });
      if (existing) {
        throw new ConflictException('El correo del dueño ya está registrado');
      }

      const businessType = await manager.getRepository(BusinessType).findOne({
        where: { uuid: input.businessTypeUuid },
      });
      if (!businessType) {
        throw new NotFoundException(
          `Tipo de negocio ${input.businessTypeUuid} no encontrado`,
        );
      }

      const plan = await manager
        .getRepository(Plan)
        .findOne({ where: { code: input.planCode, isActive: true } });
      if (!plan) {
        throw new NotFoundException(`Plan ${input.planCode} no encontrado`);
      }

      const role = await this.rolesService.findStoreRole(manager, ROLE.OWNER);

      const user = await manager.getRepository(User).save(
        manager.getRepository(User).create({
          uuid: uuidv4(),
          firstname: input.ownerFirstname,
          lastname: input.ownerLastname,
          email,
          passwordHash: await bcrypt.hash(input.ownerPassword, BCRYPT_ROUNDS),
          phone: input.ownerPhone,
          status: UserStatus.ACTIVE,
        }),
      );

      const tenant = await manager.getRepository(UserTenant).save(
        manager.getRepository(UserTenant).create({
          uuid: uuidv4(),
          userId: user.id,
          roleId: role.id,
          isOwner: true,
          status: UserTenantStatus.ACTIVE,
          joinedAt: new Date(),
          createdBy: createdByUserId,
        }),
      );

      const store = await manager.getRepository(Store).save(
        manager.getRepository(Store).create({
          uuid: uuidv4(),
          userTenantId: tenant.id,
          businessTypeId: businessType.id,
          name: input.name,
          legalName: input.legalName,
          taxId,
          fiscalRegime: input.taxEnabled ? FiscalRegime.GENERAL : null,
          taxpayerPersonType: inferPersonTypeFromRuc(taxId),
          email: input.email,
          phone: input.phone,
          address: input.address,
          currencyCode: input.currencyCode ?? DEFAULT_CURRENCY,
          status: StoreStatus.ACTIVE,
        }),
      );

      // Sin sucursal no hay dónde abrir caja ni a dónde asignar existencias.
      await manager.getRepository(StoreBranch).save(
        manager.getRepository(StoreBranch).create({
          uuid: uuidv4(),
          storeId: store.id,
          name: input.branchName?.trim() || 'Principal',
          code: 'PRINCIPAL',
          address: input.address,
          phone: input.phone,
          isMain: true,
        }),
      );

      // IVA y fiado se pactan en la visita; si no se dicen, quedan apagados,
      // que es lo que corresponde a la mayoría de los giros (docs/taxes.md).
      await manager.getRepository(StoreSetting).save(
        manager.getRepository(StoreSetting).create({
          uuid: uuidv4(),
          storeId: store.id,
          taxEnabled: input.taxEnabled ?? false,
          allowCreditSales: input.allowCreditSales ?? false,
          defaultCreditLimit: input.defaultCreditLimit ?? 0,
          fiscalCountryCode: DEFAULT_FISCAL_COUNTRY,
        }),
      );

      const trialDays = input.trialDays ?? plan.trialDays ?? 0;
      const enPrueba = trialDays > 0;
      const trialEndsAt = enPrueba
        ? new Date(Date.now() + trialDays * 24 * 60 * 60 * 1000)
        : null;

      // El período solo se abre si la suscripción arranca cobrando. En prueba
      // no hay nada que facturar, y abrirlo haría que la generación de cargos
      // le emitiera uno a quien todavía no ha empezado a pagar.
      const periodo = enPrueba ? null : this.currentPeriod();

      await manager.getRepository(StoreSubscription).save(
        manager.getRepository(StoreSubscription).create({
          uuid: uuidv4(),
          storeId: store.id,
          planId: plan.id,
          status: enPrueba
            ? SubscriptionStatus.TRIAL
            : SubscriptionStatus.ACTIVE,
          trialEndsAt: trialEndsAt ?? undefined,
          agreedPrice: input.agreedPrice ?? undefined,
          currencyCode: input.currencyCode ?? DEFAULT_CURRENCY,
          currentPeriodStart: periodo?.start,
          currentPeriodEnd: periodo?.end,
        }),
      );

      await this.seedModulesFromBusinessType(
        manager,
        store.id,
        businessType.id,
        createdByUserId,
      );

      await this.seedPaymentMethods(manager, store.id);

      await this.audit.record(
        {
          action: AuditAction.CREATE,
          entityType: 'stores',
          entityId: store.uuid,
          description: `Dio de alta ${store.name} en plan ${plan.code}`,
          userId: createdByUserId,
          storeId: store.id,
          request,
        },
        manager,
      );

      return {
        status: 'ok',
        uuid: store.uuid,
        message: `Tienda ${store.name} creada`,
      };
    });
  }

  /**
   * Enciende o apaga el cobro de IVA de una tienda.
   *
   * Es de Nicore y no del dueño porque reinterpreta ventas ya cobradas (ver
   * docs/store-config.md). Encenderlo fija el régimen en GENERAL: solo ese
   * régimen traslada IVA (R6). Apagarlo no toca el régimen.
   */
  async setTaxEnabled(
    storeUuid: string,
    taxEnabled: boolean,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.dataSource.transaction(async (manager) => {
      const store = await manager
        .getRepository(Store)
        // Bloquea la fila: serializa con la edición del perfil fiscal del dueño
        // para que no quede CUOTA_FIJA con IVA encendido.
        .findOne({
          where: { uuid: storeUuid },
          lock: { mode: 'pessimistic_write' },
        });
      if (!store) throw new NotFoundException('Esa tienda no existe.');

      const settingsRepo = manager.getRepository(StoreSetting);
      const settings =
        (await settingsRepo.findOne({ where: { storeId: store.id } })) ??
        settingsRepo.create({
          uuid: uuidv4(),
          storeId: store.id,
          taxEnabled: false,
          fiscalCountryCode: DEFAULT_FISCAL_COUNTRY,
        });

      const changes: Array<{
        fieldName: string;
        oldValue: string;
        newValue: string;
      }> = [];

      if ((settings.taxEnabled ?? false) !== taxEnabled) {
        changes.push({
          fieldName: 'taxEnabled',
          oldValue: settings.taxEnabled ? 'sí' : 'no',
          newValue: taxEnabled ? 'sí' : 'no',
        });
        settings.taxEnabled = taxEnabled;
      }

      const mustSetRegime =
        taxEnabled && store.fiscalRegime !== FiscalRegime.GENERAL;
      if (mustSetRegime) {
        changes.push({
          fieldName: 'fiscalRegime',
          oldValue: store.fiscalRegime ?? '—',
          newValue: FiscalRegime.GENERAL,
        });
        store.fiscalRegime = FiscalRegime.GENERAL;
      }

      if (changes.length === 0) {
        return { status: 'ok', uuid: store.uuid, message: 'Sin cambios.' };
      }

      if (changes.some((c) => c.fieldName === 'taxEnabled')) {
        await settingsRepo.save(settings);
      }
      if (mustSetRegime) await manager.getRepository(Store).save(store);

      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'store_settings',
          entityId: store.uuid,
          description: taxEnabled
            ? `Encendió el cobro de IVA de ${store.name}`
            : `Apagó el cobro de IVA de ${store.name}`,
          userId,
          storeId: store.id,
          request,
          changes,
        },
        manager,
      );

      return {
        status: 'ok',
        uuid: store.uuid,
        message: taxEnabled ? 'Ahora cobra IVA.' : 'Ya no cobra IVA.',
      };
    });
  }

  /**
   * El período que cubre el primer cargo: mensual y por adelantado
   * (docs/plans-and-billing.md, sección 6).
   *
   * Se calcula en la zona de **Nicore**, no en la de la tienda: es su propia
   * cobranza. Postgres corre en UTC y Nicaragua es UTC−6, así que una tienda
   * dada de alta a las 7 de la noche caería en el día siguiente y el período
   * arrancaría un día corrido, sin que nada avise.
   *
   * Las columnas son `date`, así que se guardan como `YYYY-MM-DD`.
   */
  private currentPeriod(): { start: string; end: string } {
    const hoy = new Intl.DateTimeFormat('en-CA', {
      timeZone: this.configService.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const [year, month, day] = hoy.split('-').map(Number);

    // `month` viene 1-based y `Date.UTC` espera el mes 0-based, así que pasarlo
    // tal cual ya apunta al mes siguiente. Con día 0 devuelve el último de ese
    // mes, que es como se averigua cuántos tiene.
    const diasDelMesSiguiente = new Date(
      Date.UTC(year, month + 1, 0),
    ).getUTCDate();

    // Un alta del 31 de enero no puede terminar el 31 de febrero. Cuando el mes
    // siguiente es más corto, el período cierra el último día que tenga: del 31
    // de enero al 28 de febrero. En el resto de los casos es el mismo día menos
    // uno — del 16 de agosto al 15 de septiembre.
    const fin =
      day > diasDelMesSiguiente
        ? new Date(Date.UTC(year, month, diasDelMesSiguiente))
        : new Date(Date.UTC(year, month, day - 1));

    return { start: hoy, end: fin.toISOString().slice(0, 10) };
  }

  /**
   * Precarga los módulos sugeridos del giro.
   *
   * Es una copia y no una referencia viva a propósito: si mañana se le añade
   * un módulo a la plantilla de "ferretería", las ferreterías que ya se
   * vendieron no deberían estrenarlo solas. Lo que se le vendió a cada tienda
   * queda escrito en su fila (docs/plans-and-billing.md, sección 9).
   */
  /**
   * Los métodos de pago con los que la tienda puede cobrar desde el primer día.
   *
   * **Sin esto la tienda no puede vender.** `CheckoutService` rechaza cualquier
   * venta sin un método de pago, y no había ni servicio ni mutación ni pantalla
   * que los creara: una tienda recién dada de alta desde el console quedaba
   * inservible hasta que alguien los insertaba por debajo en la base. Lo
   * descubrió la siembra de la tienda de demostración, que tuvo que hacer
   * exactamente eso.
   *
   * Van acá y no en una migración por lo mismo que los módulos y los ajustes:
   * son datos **de una tienda**, no del esquema.
   *
   * Los tres son los que se usan en Nicaragua. `allowsChange` solo en efectivo:
   * dar cambio de una transferencia no es dar cambio, es devolver plata que
   * nunca entró a la gaveta. `requiresReference` en los otros dos porque un
   * cobro con tarjeta o una transferencia sin número no se puede conciliar
   * después con el estado de cuenta.
   */
  private async seedPaymentMethods(
    manager: EntityManager,
    storeId: number,
  ): Promise<void> {
    const repo = manager.getRepository(PaymentMethod);

    const plantilla: Array<{
      code: string;
      name: string;
      type: PaymentMethodType;
      allowsChange: boolean;
      requiresReference: boolean;
    }> = [
      {
        code: 'EFECTIVO',
        name: 'Efectivo',
        type: PaymentMethodType.CASH,
        allowsChange: true,
        requiresReference: false,
      },
      {
        code: 'TARJETA',
        name: 'Tarjeta',
        type: PaymentMethodType.CARD,
        allowsChange: false,
        requiresReference: true,
      },
      {
        code: 'TRANSFER',
        name: 'Transferencia',
        type: PaymentMethodType.BANK_TRANSFER,
        allowsChange: false,
        requiresReference: true,
      },
    ];

    await repo.save(
      plantilla.map((fila) =>
        repo.create({
          uuid: uuidv4(),
          storeId,
          code: fila.code,
          name: fila.name,
          type: fila.type,
          allowsChange: fila.allowsChange,
          requiresReference: fila.requiresReference,
          isActive: true,
        }),
      ),
    );
  }

  private async seedModulesFromBusinessType(
    manager: EntityManager,
    storeId: number,
    businessTypeId: number,
    updatedBy: number,
  ): Promise<void> {
    const plantilla = await manager.getRepository(BusinessTypeModule).find({
      where: { businessTypeId },
    });

    if (plantilla.length === 0) return;

    await manager.getRepository(StoreModuleEntity).save(
      plantilla.map((fila) =>
        manager.getRepository(StoreModuleEntity).create({
          storeId,
          moduleId: fila.moduleId,
          isEnabled: true,
          updatedBy,
        }),
      ),
    );
  }

  /**
   * Las fechas se declaran `String` en el esquema, y el driver las devuelve
   * como `Date`. GraphQL serializa un objeto llamando a su `valueOf()`, que en
   * una fecha da el timestamp: el campo salía como `"1786867121402"` y el
   * front no podía formatearlo. Se pasan a ISO explícitamente.
   */
  private toIso(value: string | Date | null): string | null {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  /**
   * Postgres devuelve `numeric` y `bigint` como cadena para no perder
   * precisión; el esquema los declara `Float` e `Int`. Sin esta conversión
   * GraphQL devuelve `"18750.00"` y el front lo suma como texto.
   */
  private toRow(r: StoreRow): PlatformStoreRow {
    return {
      uuid: r.uuid,
      name: r.name,
      legalName: r.legal_name,
      taxId: r.tax_id,
      phone: r.phone,
      status: r.status,
      taxEnabled: r.tax_enabled === true,
      fiscalRegime: r.fiscal_regime,
      businessTypeName: r.business_type_name,
      businessTypeCode: r.business_type_code,
      ownerName: r.owner_name,
      ownerEmail: r.owner_email,
      planCode: r.plan_code,
      planName: r.plan_name,
      subscriptionStatus: r.subscription_status,
      monthlyPrice: r.monthly_price === null ? null : Number(r.monthly_price),
      trialEndsAt: this.toIso(r.trial_ends_at),
      branchCount: Number(r.branch_count),
      overdueAmount: Number(r.overdue_amount ?? 0),
      createdAt: this.toIso(r.created_at) ?? '',
    };
  }
}
