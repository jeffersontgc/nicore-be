import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { Supplier } from '../entities/supplier.entity';
import { SuppliersPaginated } from '../models/suppliers';
import { FetchSuppliersArgs } from '../dto/fetch-suppliers.args';
import { SuppliersService } from '../services/suppliers.service';

/** Resolver GraphQL de consultas de proveedores. */
@Resolver(() => Supplier)
export class SuppliersResolver {
  constructor(private readonly suppliersService: SuppliersService) {}

  /** Lista paginada de proveedores. */
  @UseGuards(GqlAuthGuard)
  @Query(() => SuppliersPaginated, { name: 'suppliers' })
  suppliers(@Args() args: FetchSuppliersArgs): Promise<SuppliersPaginated> {
    return this.suppliersService.findAll(args);
  }

  /** Proveedor por UUID (incluye contactos y direcciones). */
  @UseGuards(GqlAuthGuard)
  @Query(() => Supplier, { name: 'supplier' })
  supplier(
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<Supplier> {
    return this.suppliersService.findOne(uuid);
  }
}
