import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import {
  AdjustmentsPaginated,
  DocumentLineRow,
  LedgerPaginated,
  StockPaginated,
  TransfersPaginated,
} from '../models/inventory-views';
import {
  FetchInventoryDocumentsArgs,
  FetchLedgerArgs,
  FetchStockArgs,
} from '../dto/fetch-inventory-views.args';
import {
  CreateAdjustmentInput,
  CreateTransferInput,
  ReceiveTransferInput,
  SetStockLevelsInput,
} from '../dto/inventory.input';
import { InventoryViewsService } from '../services/inventory-views.service';
import { InventoryWriteService } from '../services/inventory-write.service';

/**
 * Las pantallas de inventario.
 *
 * **Las consultas las ve cualquiera de la tienda.** Un vendedor necesita mirar
 * si queda mercadería tanto como el dueño, y esconderle el saldo lo obliga a ir
 * al estante a comprobarlo con el cliente esperando.
 *
 * **Las escrituras son del dueño**, con `StoreOwnerGuard` por método. Un ajuste
 * es la vía directa para tapar un faltante: quien puede corregir el saldo a
 * mano puede hacer desaparecer lo que se llevó. Por eso la corrección la firma
 * el dueño y queda en el libro con su nombre.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard)
export class InventoryViewsResolver {
  constructor(
    private readonly views: InventoryViewsService,
    private readonly write: InventoryWriteService,
  ) {}

  // ─── Consultas ────────────────────────────────────────────────────────────

  /** Existencias por variante y sucursal, con su valor. */
  @Query(() => StockPaginated, { name: 'inventoryStock' })
  inventoryStock(
    @Tenant() scope: TenantScope,
    @Args() args: FetchStockArgs,
  ): Promise<StockPaginated> {
    return this.views.findStock(scope, args);
  }

  /** El libro de movimientos, con el documento que originó cada uno. */
  @Query(() => LedgerPaginated, { name: 'inventoryLedger' })
  inventoryLedger(
    @Tenant() scope: TenantScope,
    @Args() args: FetchLedgerArgs,
  ): Promise<LedgerPaginated> {
    return this.views.findLedger(scope, args);
  }

  @Query(() => AdjustmentsPaginated, { name: 'inventoryAdjustments' })
  inventoryAdjustments(
    @Tenant() scope: TenantScope,
    @Args() args: FetchInventoryDocumentsArgs,
  ): Promise<AdjustmentsPaginated> {
    return this.views.findAdjustments(scope, args);
  }

  @Query(() => [DocumentLineRow], { name: 'adjustmentLines' })
  adjustmentLines(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<DocumentLineRow[]> {
    return this.views.findAdjustmentLines(scope, uuid);
  }

  @Query(() => TransfersPaginated, { name: 'stockTransfers' })
  stockTransfers(
    @Tenant() scope: TenantScope,
    @Args() args: FetchInventoryDocumentsArgs,
  ): Promise<TransfersPaginated> {
    return this.views.findTransfers(scope, args);
  }

  @Query(() => [DocumentLineRow], { name: 'transferLines' })
  transferLines(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<DocumentLineRow[]> {
    return this.views.findTransferLines(scope, uuid);
  }

  // ─── Escrituras ───────────────────────────────────────────────────────────

  /** Registra un conteo y asienta su diferencia. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  createInventoryAdjustment(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreateAdjustmentInput,
  ): Promise<SuccessResponse> {
    return this.write.createAdjustment(scope, user.id, input);
  }

  /** Arma un traslado en borrador. Todavía no mueve mercadería. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  createStockTransfer(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: CreateTransferInput,
  ): Promise<SuccessResponse> {
    return this.write.createTransfer(scope, user.id, input);
  }

  /** Envía el traslado: saca la mercadería del origen. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  shipStockTransfer(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.write.shipTransfer(scope, user.id, uuid);
  }

  /**
   * Recibe el traslado.
   *
   * **Sin `StoreOwnerGuard`**: quien recibe la camioneta es quien atiende la
   * sucursal de destino, y esperar al dueño para contar cajas deja la
   * mercadería fuera del sistema toda la tarde. Lo que llegó de menos queda
   * registrado con su nombre, que es la salvaguarda que de verdad importa.
   */
  @Mutation(() => SuccessResponse)
  receiveStockTransfer(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('input') input: ReceiveTransferInput,
  ): Promise<SuccessResponse> {
    return this.write.receiveTransfer(scope, user.id, input);
  }

  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  cancelStockTransfer(
    @Tenant() scope: TenantScope,
    @CurrentUser() user: ValidatedUser,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('reason', { type: () => String }) reason: string,
  ): Promise<SuccessResponse> {
    return this.write.cancelTransfer(scope, user.id, uuid, reason);
  }

  /** Fija el mínimo y la cantidad a pedir de una variante en una sucursal. */
  @Mutation(() => SuccessResponse)
  @UseGuards(StoreOwnerGuard)
  setStockLevels(
    @Tenant() scope: TenantScope,
    @Args('input') input: SetStockLevelsInput,
  ): Promise<SuccessResponse> {
    return this.write.setStockLevels(scope, input);
  }
}
