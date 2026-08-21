import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { UserStatus, UserTenantStatus } from '../../utils/enums';
import { FetchStoreUsersArgs } from '../dto/fetch-store-users.args';
import { StoreUserRow, StoreUsersView } from '../models/store-user-views';

type Row = Record<string, string | boolean | null>;

const text = (
  value: string | boolean | null | undefined,
): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

const date = (value: string | boolean | null): Date | undefined =>
  typeof value === 'string' ? new Date(value) : undefined;

/**
 * Quién puede entrar a esta tienda.
 *
 * Sustituye a las consultas `users` y `user`, que **no acotaban por tienda**:
 * cualquier sesión válida —una vendedora incluida— listaba las cuentas de todos
 * los negocios de la plataforma y el correo del superadministrador. Se comprobó
 * con un token de vendedora antes de reescribirlo.
 *
 * La gente llega por dos caminos distintos y hay que unir los dos:
 *
 * - **El dueño**, al que la tienda apunta por `stores.user_tenant_id`. No tiene
 *   fila en `users_tenants_stores`; la tienda es suya, no una asignación.
 * - **El personal**, que sí cuelga de `users_tenants_stores`.
 *
 * Buscar solo por la segunda deja al dueño fuera de su propia lista de usuarios,
 * que es justo la pantalla donde espera verse.
 */
@Injectable()
export class StoreUsersViewsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async findAll(
    scope: TenantScope,
    args: FetchStoreUsersArgs,
  ): Promise<StoreUsersView> {
    const storeId = this.singleStoreId(scope);
    const search = args.search?.trim() ?? '';
    const take = args.take;
    const skip = (args.page - 1) * take;

    // El `from` y el `where` son uno solo para las filas y para los totales: con
    // dos copias, un filtro nuevo se añade a una y no a la otra, y la cifra de
    // arriba deja de cuadrar con la lista de abajo sin que nada avise.
    const from = `
      FROM users_tenants ut
      JOIN users u ON u.id = ut.user_id AND u.deleted_at IS NULL
      JOIN roles r ON r.id = ut.role_id
      -- La ficha de empleado no cuelga de la cuenta: son cosas distintas y se
      -- unen por la tabla puente. El alta de un vendedor crea las dos y las
      -- enlaza; una ficha creada a mano en /empleados no tiene cuenta, y una
      -- cuenta puede existir sin expediente.
      LEFT JOIN employee_users eu ON eu.user_id = u.id
      LEFT JOIN employees e
             ON e.id = eu.employee_id AND e.store_id = $1
            AND e.deleted_at IS NULL
     WHERE (
             ut.id = (SELECT s.user_tenant_id FROM stores s WHERE s.id = $1)
             OR EXISTS (
               SELECT 1 FROM users_tenants_stores uts
                WHERE uts.user_tenant_id = ut.id AND uts.store_id = $1
             )
           )
       AND ($2::text IS NULL
            OR u.firstname ILIKE '%' || $2 || '%'
            OR u.lastname ILIKE '%' || $2 || '%'
            OR btrim(concat_ws(' ', u.firstname, u.lastname)) ILIKE '%' || $2 || '%'
            OR u.email ILIKE '%' || $2 || '%')
       AND ($3::text IS NULL OR ut.status::text = $3)
       AND ($4::boolean IS NOT TRUE OR e.id IS NULL)`;

    const params = [
      storeId,
      search.length > 0 ? search : null,
      args.status ?? null,
      args.withoutEmployeeOnly ?? null,
    ];

    const rows = await this.dataSource.query<Row[]>(
      `
      SELECT u.uuid::text AS user_uuid, ut.uuid::text AS membership_uuid,
             u.firstname, u.lastname, u.email, u.phone,
             r.name AS role_name,
             ut.is_owner,
             ut.status::text AS status,
             u.status::text AS account_status,
             e.uuid::text AS employee_uuid,
             ut.last_access_at, u.last_login_at, ut.created_at
      ${from}
      -- El dueño primero, y después por nombre: es el orden en el que alguien
      -- busca a una persona en una lista de gente, no por fecha de alta.
      ORDER BY ut.is_owner DESC,
               btrim(concat_ws(' ', u.firstname, u.lastname)) ASC
      LIMIT ${take} OFFSET ${skip}`,
      params,
    );

    const [totals] = await this.dataSource.query<Row[]>(
      `
      SELECT count(*)::text AS total,
             count(*) FILTER (WHERE ut.status = 'ACTIVE')::text AS activos,
             count(*) FILTER (WHERE ut.status <> 'ACTIVE')::text AS bloqueados
      ${from}`,
      params,
    );

    const total = Number(totals?.total ?? 0);
    const lastPage = Math.max(1, Math.ceil(total / take));

    return {
      data: rows.map((row) => this.toRow(row)),
      total,
      currentPage: args.page,
      prevPage: args.page > 1 ? args.page - 1 : null,
      nextPage: args.page < lastPage ? args.page + 1 : null,
      lastPage,
      activeCount: Number(totals?.activos ?? 0),
      blockedCount: Number(totals?.bloqueados ?? 0),
    };
  }

  private toRow(row: Row): StoreUserRow {
    return {
      uuid: text(row.user_uuid) ?? '',
      membershipUuid: text(row.membership_uuid) ?? '',
      firstname: text(row.firstname) ?? '',
      lastname: text(row.lastname) ?? '',
      email: text(row.email) ?? '',
      phone: text(row.phone),
      roleName: text(row.role_name) ?? '',
      // `query()` devuelve el booleano como booleano, pero el tipo de la fila es
      // laxo a propósito: se normaliza para que una 'f' de texto no pase por
      // verdadera y el dueño no salga sin serlo.
      isOwner: row.is_owner === true || row.is_owner === 't',
      status: (text(row.status) ?? UserTenantStatus.ACTIVE) as UserTenantStatus,
      accountStatus: (text(row.account_status) ??
        UserStatus.ACTIVE) as UserStatus,
      employeeUuid: text(row.employee_uuid),
      lastAccessAt: date(row.last_access_at),
      lastLoginAt: date(row.last_login_at),
      createdAt: date(row.created_at) ?? new Date(),
    };
  }

  private singleStoreId(scope: TenantScope): number {
    const [storeId] = scope.effectiveStoreIds;
    if (!storeId || scope.effectiveStoreIds.length > 1) {
      throw new BadRequestException('Elegí una tienda para ver sus usuarios.');
    }
    return storeId;
  }
}
