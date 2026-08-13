import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { Customer } from '../entities/customer.entity';
import { CustomerAddress } from '../entities/customer-address.entity';
import { CustomersPaginated } from '../models/customers';
import { FetchCustomersArgs } from '../dto/fetch-customers.args';
import { CustomersService } from '../services/customers.service';

/** Resolver de consultas de clientes. */
@Resolver(() => Customer)
export class CustomersResolver {
  constructor(private readonly customersService: CustomersService) {}

  /** Lista paginada de clientes. */
  @UseGuards(GqlAuthGuard)
  @Query(() => CustomersPaginated, { name: 'customers' })
  customers(@Args() args: FetchCustomersArgs) {
    return this.customersService.findAll(args);
  }

  /** Obtiene un cliente por su UUID. */
  @UseGuards(GqlAuthGuard)
  @Query(() => Customer, { name: 'customer' })
  customer(@Args('uuid', { type: () => String }) uuid: string) {
    return this.customersService.findOne(uuid);
  }

  /** Lista las direcciones de un cliente. */
  @UseGuards(GqlAuthGuard)
  @Query(() => [CustomerAddress], { name: 'customerAddresses' })
  customerAddresses(
    @Args('customerUuid', { type: () => String }) customerUuid: string,
  ) {
    return this.customersService.findAllAddresses(customerUuid);
  }
}
