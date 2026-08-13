import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { Supplier } from '../entities/supplier.entity';
import { SuppliersPaginated } from '../models/suppliers';
import { FetchSuppliersArgs } from '../dto/fetch-suppliers.args';
import { SuppliersService } from '../services/suppliers.service';

/**
 * Resolver GraphQL de consultas de proveedores.
 *
 * Todas las consultas van acotadas por TenantScope: el `storeUuid` que envía
 * el cliente sirve para filtrar, pero es TenantGuard quien verifica que esa
 * tienda le pertenezca antes de que la consulta llegue al servicio.
 */
@Resolver(() => Supplier)
@UseGuards(GqlAuthGuard, TenantGuard)
export class SuppliersResolver {
  constructor(private readonly suppliersService: SuppliersService) {}

  /** Lista paginada de proveedores. */
  @Query(() => SuppliersPaginated, { name: 'suppliers' })
  suppliers(
    @Tenant() scope: TenantScope,
    @Args() args: FetchSuppliersArgs,
  ): Promise<SuppliersPaginated> {
    return this.suppliersService.findAll(scope, args);
  }

  /** Proveedor por UUID (incluye contactos y direcciones). */
  @Query(() => Supplier, { name: 'supplier' })
  supplier(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<Supplier> {
    return this.suppliersService.findOne(scope, uuid);
  }
}
