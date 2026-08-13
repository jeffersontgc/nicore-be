import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { CashRegister } from '../entities/cash-register.entity';
import { CashRegistersPaginated } from '../models/cash-registers';
import { FetchCashRegistersArgs } from '../dto/fetch-cash-registers.args';
import { CashRegistersService } from '../services/cash-registers.service';

/**
 * Resolver de consultas de cajas registradoras.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => CashRegister)
@UseGuards(GqlAuthGuard, TenantGuard)
export class CashRegistersResolver {
  constructor(private readonly cashRegistersService: CashRegistersService) {}

  /** Lista paginada de cajas registradoras. */
  @Query(() => CashRegistersPaginated, { name: 'cashRegisters' })
  cashRegisters(
    @Tenant() scope: TenantScope,
    @Args() args: FetchCashRegistersArgs,
  ) {
    return this.cashRegistersService.findAll(scope, args);
  }

  /** Obtiene una caja registradora por su UUID. */
  @Query(() => CashRegister, { name: 'cashRegister' })
  cashRegister(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
  ) {
    return this.cashRegistersService.findOne(scope, uuid);
  }
}
