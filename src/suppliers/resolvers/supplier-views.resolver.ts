import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import {
  FetchSupplierDirectoryArgs,
  FetchSupplierProductsArgs,
  FetchSupplierStatementArgs,
} from '../dto/fetch-supplier-views.args';
import {
  CreateSupplierInput,
  SupplierAddressInput,
  SupplierContactInput,
  SupplierProductInput,
  UpdateSupplierInput,
} from '../dto/supplier.input';
import {
  SupplierAddressRow,
  SupplierContactRow,
  SupplierDirectoryView,
  SupplierProductsView,
  SupplierProfile,
  SupplierStatementView,
} from '../models/supplier-views';
import { SupplierViewsService } from '../services/supplier-views.service';
import { SuppliersWriteService } from '../services/suppliers-write.service';

/**
 * Las pantallas de proveedores.
 *
 * **La agenda la lleva cualquiera de la tienda.** Registrar al señor que trajo
 * los huevos, apuntar el teléfono del vendedor o anotar a qué precio deja el
 * quintal es trabajo del mostrador, y hacerlo esperar al dueño termina con el
 * dato en un cuaderno.
 *
 * **Lo que toca la plata sí es del dueño**: el límite de crédito y el estado del
 * proveedor. El primero es un número que sale en la ficha y condiciona la
 * compra; el segundo saca al proveedor de los desplegables de toda la tienda.
 * Por eso `updateSupplier` está partido en dos mutaciones y no en una sola con
 * campos que unos pueden mandar y otros no —una mutación que a veces obedece y
 * a veces no es peor que dos mutaciones claras—.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard)
export class SupplierViewsResolver {
  constructor(
    private readonly views: SupplierViewsService,
    private readonly write: SuppliersWriteService,
  ) {}

  // ─── Lectura ──────────────────────────────────────────────────────────────

  /** El directorio, ordenado por lo vencido. */
  @Query(() => SupplierDirectoryView, { name: 'supplierDirectory' })
  supplierDirectory(
    @Tenant() scope: TenantScope,
    @Args() args: FetchSupplierDirectoryArgs,
  ): Promise<SupplierDirectoryView> {
    return this.views.findDirectory(scope, args);
  }

  /**
   * La ficha completa: datos, deuda, historial y cuánto se tarda en pagarle.
   *
   * El `storeUuid` no lo lee este método —lo lee `TenantGuard` de los
   * argumentos para acotar el alcance antes de entrar aquí—, pero tiene que
   * estar declarado: un argumento que el esquema no conoce se rechaza con un
   * 400 antes de llegar al guard.
   */
  @Query(() => SupplierProfile, { name: 'supplierProfile' })
  supplierProfile(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<SupplierProfile> {
    return this.views.findProfile(scope, uuid);
  }

  @Query(() => [SupplierContactRow], { name: 'supplierContacts' })
  supplierContacts(
    @Tenant() scope: TenantScope,
    @Args('supplierUuid', { type: () => String }) supplierUuid: string,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<SupplierContactRow[]> {
    return this.views.findContacts(scope, supplierUuid);
  }

  @Query(() => [SupplierAddressRow], { name: 'supplierAddresses' })
  supplierAddresses(
    @Tenant() scope: TenantScope,
    @Args('supplierUuid', { type: () => String }) supplierUuid: string,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<SupplierAddressRow[]> {
    return this.views.findAddresses(scope, supplierUuid);
  }

  /** Qué surte, a qué precio suyo y contra qué costo nuestro. */
  @Query(() => SupplierProductsView, { name: 'supplierProducts' })
  supplierProducts(
    @Tenant() scope: TenantScope,
    @Args() args: FetchSupplierProductsArgs,
  ): Promise<SupplierProductsView> {
    return this.views.findProducts(scope, args);
  }

  /** El estado de cuenta, con saldo de arranque y de cierre. */
  @Query(() => SupplierStatementView, { name: 'supplierStatement' })
  supplierStatement(
    @Tenant() scope: TenantScope,
    @Args() args: FetchSupplierStatementArgs,
  ): Promise<SupplierStatementView> {
    return this.views.findStatement(scope, args);
  }

  // ─── Escritura ────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  createSupplier(
    @Tenant() scope: TenantScope,
    @Args('input') input: CreateSupplierInput,
  ): Promise<SuccessResponse> {
    return this.write.create(scope, input);
  }

  /**
   * Cambios en la ficha, incluidos el límite y el estado.
   *
   * Va con `StoreOwnerGuard` porque los dos campos que sí pesan viven aquí. El
   * resto —teléfono, correo, notas— viaja con ellos por no partir la ficha en
   * dos formularios que la tienda tendría que aprender a distinguir.
   */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  updateSupplier(
    @Tenant() scope: TenantScope,
    @Args('input') input: UpdateSupplierInput,
  ): Promise<SuccessResponse> {
    return this.write.update(scope, input);
  }

  @Mutation(() => SuccessResponse)
  addSupplierContact(
    @Tenant() scope: TenantScope,
    @Args('input') input: SupplierContactInput,
  ): Promise<SuccessResponse> {
    return this.write.addContact(scope, input);
  }

  @Mutation(() => SuccessResponse)
  removeSupplierContact(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.write.removeContact(scope, uuid);
  }

  @Mutation(() => SuccessResponse)
  addSupplierAddress(
    @Tenant() scope: TenantScope,
    @Args('input') input: SupplierAddressInput,
  ): Promise<SuccessResponse> {
    return this.write.addAddress(scope, input);
  }

  @Mutation(() => SuccessResponse)
  removeSupplierAddress(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.write.removeAddress(scope, uuid);
  }

  /** Vincula un producto, o corrige el costo y el plazo si ya estaba. */
  @Mutation(() => SuccessResponse)
  linkSupplierProduct(
    @Tenant() scope: TenantScope,
    @Args('input') input: SupplierProductInput,
  ): Promise<SuccessResponse> {
    return this.write.linkProduct(scope, input);
  }

  @Mutation(() => SuccessResponse)
  unlinkSupplierProduct(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('supplierUuid', { type: () => String }) supplierUuid: string,
    @Args('variantUuid', { type: () => String }) variantUuid: string,
  ): Promise<SuccessResponse> {
    return this.write.unlinkProduct(scope, supplierUuid, variantUuid);
  }
}
