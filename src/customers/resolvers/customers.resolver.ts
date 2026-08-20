import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { Customer } from '../entities/customer.entity';
import { CustomerAddress } from '../entities/customer-address.entity';
import { CustomersPaginated } from '../models/customers';
import { FetchCustomersArgs } from '../dto/fetch-customers.args';
import { CustomersService } from '../services/customers.service';

/**
 * Resolver de consultas de clientes.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => Customer)
@UseGuards(GqlAuthGuard, TenantGuard)
export class CustomersResolver {
  constructor(private readonly customersService: CustomersService) {}

  /** Lista paginada de clientes. */
  @Query(() => CustomersPaginated, { name: 'customers' })
  customers(@Tenant() scope: TenantScope, @Args() args: FetchCustomersArgs) {
    return this.customersService.findAll(scope, args);
  }

  /** Obtiene un cliente por su UUID. */
  @Query(() => Customer, { name: 'customer' })
  customer(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
  ) {
    return this.customersService.findOne(scope, uuid);
  }

  /**
   * Lista las direcciones de un cliente.
   *
   * El `storeUuid` no lo lee este método —lo lee TenantGuard de los argumentos
   * para acotar el alcance—, pero tiene que estar declarado: un argumento que
   * el esquema no conoce se rechaza con un 400 antes de llegar al guard.
   */
  @Query(() => [CustomerAddress], { name: 'customerAddresses' })
  customerAddresses(
    @Tenant() scope: TenantScope,
    @Args('customerUuid', { type: () => String }) customerUuid: string,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ) {
    return this.customersService.findAllAddresses(scope, customerUuid);
  }
}
