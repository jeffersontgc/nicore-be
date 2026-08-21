import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { AuditWriterService } from '../../audit/services/audit-writer.service';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { AuditAction, UserTenantStatus } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { SetStoreUserAccessInput } from '../dto/set-store-user-access.input';

interface MembershipRow {
  membership_id: string;
  status: string;
  is_owner: boolean;
  nombre: string;
  email: string;
  belongs: boolean;
}

/**
 * Dar y quitar el acceso de una persona a la tienda.
 *
 * Lo que se mueve es `users_tenants.status`, que es el portero de verdad: la
 * cuenta sigue existiendo y su expediente también. Es la distinción que importa
 * cuando alguien se va —se le retira el acceso, no se le borra la historia— y
 * la que hizo que una nómina llegara a contar a un empleado ya liquidado.
 */
@Injectable()
export class StoreAccessService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly audit: AuditWriterService,
  ) {}

  async setAccess(
    input: SetStoreUserAccessInput,
    scope: TenantScope,
    userId: number,
    request?: RequestInfo,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    const [row] = await this.dataSource.query<MembershipRow[]>(
      `SELECT ut.id::text AS membership_id,
              ut.status::text AS status,
              ut.is_owner,
              btrim(concat_ws(' ', u.firstname, u.lastname)) AS nombre,
              u.email,
              -- **La comprobación que importa**: que esa membresía sea de esta
              -- tienda. Sin ella, un uuid de membresía de otro negocio dejaría
              -- al dueño de una tienda apagarle el acceso a alguien de otra.
              (
                ut.id = (SELECT s.user_tenant_id FROM stores s WHERE s.id = $2)
                OR EXISTS (
                  SELECT 1 FROM users_tenants_stores uts
                   WHERE uts.user_tenant_id = ut.id AND uts.store_id = $2
                )
              ) AS belongs
         FROM users_tenants ut
         JOIN users u ON u.id = ut.user_id
        WHERE ut.uuid = $1::uuid`,
      [input.membershipUuid, storeId],
    );

    if (!row || !row.belongs) {
      throw new NotFoundException('Esa persona no tiene acceso a esta tienda.');
    }

    // Al dueño no se le quita: la tienda es suya y quedaría sin nadie que pueda
    // volver a darlo. Es un candado y no un aviso porque no hay forma de
    // deshacerlo desde la propia aplicación.
    if (row.is_owner && !input.active) {
      throw new ForbiddenException(
        'No se le puede quitar el acceso al dueño de la tienda.',
      );
    }

    const next = input.active
      ? UserTenantStatus.ACTIVE
      : UserTenantStatus.INACTIVE;

    // `row.status` viene de `query()` como texto suelto: se compara como texto y
    // no contra el enum, que es lo que el linter señala con razón.
    if (row.status === String(next)) {
      return {
        status: 'ok',
        uuid: input.membershipUuid,
        message: input.active
          ? `${row.nombre} ya tenía acceso.`
          : `${row.nombre} ya estaba sin acceso.`,
      };
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE users_tenants
            SET status = $2::user_tenant_status,
                updated_at = CURRENT_TIMESTAMP
          WHERE id = $1`,
        [Number(row.membership_id), next],
      );

      await this.audit.record(
        {
          action: AuditAction.UPDATE,
          entityType: 'users_tenants',
          entityId: input.membershipUuid,
          description: input.active
            ? `Le dio acceso a la tienda a ${row.nombre}`
            : `Le quitó el acceso a la tienda a ${row.nombre}`,
          userId,
          storeId,
          request,
          changes: [
            { fieldName: 'status', oldValue: row.status, newValue: next },
          ],
        },
        manager,
      );
    });

    return {
      status: 'ok',
      uuid: input.membershipUuid,
      message: input.active
        ? `${row.nombre} ya puede entrar y vender.`
        : `${row.nombre} no puede entrar. Su expediente y sus ventas siguen ahí.`,
    };
  }

  private singleStoreId(scope: TenantScope): number {
    const [storeId] = scope.effectiveStoreIds;
    if (!storeId || scope.effectiveStoreIds.length > 1) {
      throw new BadRequestException('Elegí una tienda para cambiar el acceso.');
    }
    return storeId;
  }
}
