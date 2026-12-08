import { Field, Float, Int, ObjectType } from '@nestjs/graphql';
import {
  FiscalRegime,
  StoreStatus,
  SubscriptionStatus,
} from '../../utils/enums';

/**
 * Una fila del listado de tiendas del console.
 *
 * Es un modelo propio y no la entidad `Store` porque lo que el
 * superadministrador mira no es una tienda: es una tienda **con su plan, su
 * estado de cobro y su tamaño**. Devolver la entidad obligaría al cliente a
 * pedir tres relaciones más por fila, que es justo el N+1 que este modelo
 * evita resolviéndolo en una sola consulta.
 */
@ObjectType()
export class PlatformStoreRow {
  @Field(() => String)
  uuid: string;

  @Field(() => String)
  name: string;

  @Field(() => String, { nullable: true })
  legalName?: string | null;

  @Field(() => String, { nullable: true })
  taxId?: string | null;

  @Field(() => String, { nullable: true })
  phone?: string | null;

  @Field(() => StoreStatus)
  status: StoreStatus;

  /** Si la tienda cobra IVA. Lo ajusta Nicore. */
  @Field(() => Boolean)
  taxEnabled: boolean;

  /** Régimen ante la DGI; nulo = sin declarar. */
  @Field(() => FiscalRegime, { nullable: true })
  fiscalRegime?: FiscalRegime | null;

  /** Giro del negocio. */
  @Field(() => String)
  businessTypeName: string;

  @Field(() => String)
  businessTypeCode: string;

  // ─── Dueño ────────────────────────────────────────────────────────────────

  @Field(() => String)
  ownerName: string;

  /** Con el que entra al sistema, y por el que se le busca al llamar. */
  @Field(() => String)
  ownerEmail: string;

  // ─── Suscripción ──────────────────────────────────────────────────────────

  /** Nulo si la tienda todavía no tiene suscripción asignada. */
  @Field(() => String, { nullable: true })
  planCode?: string | null;

  @Field(() => String, { nullable: true })
  planName?: string | null;

  @Field(() => SubscriptionStatus, { nullable: true })
  subscriptionStatus?: SubscriptionStatus | null;

  /**
   * Lo que paga de verdad: el precio pactado, y solo si no se pactó nada, el
   * de lista. Ver `dashboards.md`.
   */
  @Field(() => Float, { nullable: true })
  monthlyPrice?: number | null;

  /** Fecha en que se le acaba la prueba, si está en una. */
  @Field(() => String, { nullable: true })
  trialEndsAt?: string | null;

  // ─── Tamaño y deuda ───────────────────────────────────────────────────────

  @Field(() => Int)
  branchCount: number;

  /**
   * Saldo vencido. Va en el listado porque es lo que decide a quién se llama,
   * y tenerlo aquí evita abrir tienda por tienda para encontrarlo.
   */
  @Field(() => Float)
  overdueAmount: number;

  @Field(() => String)
  createdAt: string;
}

@ObjectType()
export class PlatformStoresPaginated {
  @Field(() => [PlatformStoreRow])
  data: PlatformStoreRow[];

  @Field(() => Int)
  total: number;

  @Field(() => Int, { nullable: true })
  currentPage: number | null;

  @Field(() => Int, { nullable: true })
  prevPage: number | null;

  @Field(() => Int, { nullable: true })
  nextPage: number | null;

  @Field(() => Int, { nullable: true })
  lastPage: number | null;
}
