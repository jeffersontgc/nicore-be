import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import { ReqInfo } from '../../audit/decorators/request-info.decorator';
import type { RequestInfo } from '../../audit/decorators/request-info.decorator';
import { CatalogMaintenanceService } from '../services/catalog-maintenance.service';
import {
  CreatePriceListInput,
  SetPriceListActiveInput,
  SetTaxActiveInput,
  UpdatePriceListInput,
  UpdateTaxInput,
} from '../dto/catalog-maintenance.input';
import { Product } from '../entities/product.entity';
import {
  CreateBrandInput,
  CreateCategoryInput,
  CreateTaxInput,
  CreateUnitInput,
  UpdateCategoryInput,
} from '../dto/catalog-setup.input';
import {
  AddBarcodeInput,
  CreateProductInput,
  CreateProductVariantInput,
  UpdateProductInput,
  UpdateProductVariantInput,
} from '../dto/product.input';
import { CatalogSetupService } from '../services/catalog-setup.service';
import { ProductsWriteService } from '../services/products-write.service';

/**
 * La escritura del catálogo.
 *
 * Resolver aparte del de lectura porque el permiso es distinto, y esa es la
 * razón de fondo: **el catálogo lo escribe el dueño**. El vendedor consulta
 * precios todo el día y no debería poder cambiarlos; un precio editable desde
 * el mostrador es la puerta de atrás por la que se vende barato a un conocido.
 *
 * Por eso todo lo de aquí lleva `StoreOwnerGuard` además de `TenantGuard`,
 * mientras que las consultas del otro resolver van solo con el segundo.
 */
@Resolver(() => Product)
@UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
export class CatalogWriteResolver {
  constructor(
    private readonly products: ProductsWriteService,
    private readonly setup: CatalogSetupService,
    private readonly maintenance: CatalogMaintenanceService,
  ) {}

  // ─── Productos ────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  createProduct(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreateProductInput,
  ): Promise<SuccessResponse> {
    return this.products.createProduct(scope, user.id, input);
  }

  @Mutation(() => SuccessResponse)
  updateProduct(
    @Tenant() scope: TenantScope,
    @Args('input') input: UpdateProductInput,
  ): Promise<SuccessResponse> {
    return this.products.updateProduct(scope, input);
  }

  // ─── Variantes ────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  createProductVariant(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreateProductVariantInput,
  ): Promise<SuccessResponse> {
    return this.products.createVariant(scope, user.id, input);
  }

  @Mutation(() => SuccessResponse)
  updateProductVariant(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: UpdateProductVariantInput,
  ): Promise<SuccessResponse> {
    return this.products.updateVariant(scope, user.id, input);
  }

  // ─── Códigos de barras ────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  addProductBarcode(
    @Tenant() scope: TenantScope,
    @Args('input') input: AddBarcodeInput,
  ): Promise<SuccessResponse> {
    return this.products.addBarcode(scope, input);
  }

  @Mutation(() => SuccessResponse)
  removeProductBarcode(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.products.removeBarcode(scope, uuid);
  }

  @Mutation(() => SuccessResponse)
  setPrimaryBarcode(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.products.setPrimaryBarcode(scope, uuid);
  }

  // ─── Listas de apoyo ──────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  createCategory(
    @Tenant() scope: TenantScope,
    @Args('input') input: CreateCategoryInput,
  ): Promise<SuccessResponse> {
    return this.setup.createCategory(scope, input);
  }

  @Mutation(() => SuccessResponse)
  updateCategory(
    @Tenant() scope: TenantScope,
    @Args('input') input: UpdateCategoryInput,
  ): Promise<SuccessResponse> {
    return this.setup.updateCategory(scope, input);
  }

  @Mutation(() => SuccessResponse)
  createUnit(
    @Tenant() scope: TenantScope,
    @Args('input') input: CreateUnitInput,
  ): Promise<SuccessResponse> {
    return this.setup.createUnit(scope, input);
  }

  @Mutation(() => SuccessResponse)
  createBrand(
    @Tenant() scope: TenantScope,
    @Args('input') input: CreateBrandInput,
  ): Promise<SuccessResponse> {
    return this.setup.createBrand(scope, input);
  }

  @Mutation(() => SuccessResponse)
  createTax(
    @Tenant() scope: TenantScope,
    @Args('input') input: CreateTaxInput,
  ): Promise<SuccessResponse> {
    return this.setup.createTax(scope, input);
  }

  // ─── Mantenimiento de los catálogos ─────────────────────────────────────────
  //
  // Aparte del alta rápida de arriba: aquello es lo mínimo para que un producto
  // exista, esto es la pantalla de configuración. **Nada se borra**: ocho tablas
  // apuntan a cada catálogo. Ver docs/store-catalogs.md.

  @Mutation(() => SuccessResponse)
  updateTax(
    @Tenant() scope: TenantScope,
    @Args('input') input: UpdateTaxInput,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.maintenance.updateTax(scope, input, user.id, request);
  }

  /** Retira o vuelve a ofrecer un impuesto. Lo ya cobrado con él no cambia. */
  @Mutation(() => SuccessResponse)
  setTaxActive(
    @Tenant() scope: TenantScope,
    @Args('input') input: SetTaxActiveInput,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.maintenance.setTaxActive(scope, input, user.id, request);
  }

  @Mutation(() => SuccessResponse)
  createPriceList(
    @Tenant() scope: TenantScope,
    @Args('input') input: CreatePriceListInput,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.maintenance.createPriceList(scope, input, user.id, request);
  }

  @Mutation(() => SuccessResponse)
  updatePriceList(
    @Tenant() scope: TenantScope,
    @Args('input') input: UpdatePriceListInput,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.maintenance.updatePriceList(scope, input, user.id, request);
  }

  @Mutation(() => SuccessResponse)
  setPriceListActive(
    @Tenant() scope: TenantScope,
    @Args('input') input: SetPriceListActiveInput,
    @CurrentUser() user: ValidatedUser,
    @ReqInfo() request: RequestInfo,
  ): Promise<SuccessResponse> {
    return this.maintenance.setPriceListActive(scope, input, user.id, request);
  }
}
