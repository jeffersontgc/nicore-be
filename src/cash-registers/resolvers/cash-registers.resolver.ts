import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { CashRegister } from '../entities/cash-register.entity';
import { CashRegistersPaginated } from '../models/cash-registers';
import { FetchCashRegistersArgs } from '../dto/fetch-cash-registers.args';
import {
  CreateCashRegisterInput,
  UpdateCashRegisterInput,
} from '../dto/cash-register.input';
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

  /**
   * Crea una caja registradora.
   *
   * Reservada al dueño: la caja es configuración del negocio, y cada caja nueva
   * es un turno más que cuadrar. Un vendedor que pueda crearlas puede también
   * abrir una paralela y sacar la venta del arqueo de la suya.
   */
  @Mutation(() => CashRegister)
  @UseGuards(StoreOwnerGuard)
  createCashRegister(
    @Tenant() scope: TenantScope,
    @Args('input') input: CreateCashRegisterInput,
  ) {
    return this.cashRegistersService.create(scope, input);
  }

  /** Renombra, recodifica o desactiva una caja. */
  @Mutation(() => CashRegister)
  @UseGuards(StoreOwnerGuard)
  updateCashRegister(
    @Tenant() scope: TenantScope,
    @Args('input') input: UpdateCashRegisterInput,
  ) {
    return this.cashRegistersService.update(scope, input);
  }
}
