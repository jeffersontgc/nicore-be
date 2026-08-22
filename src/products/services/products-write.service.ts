import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';

/** Una variante con existencia para cargar, ya guardada. */
interface OpeningLine {
  variantId: number;
  /** Para el mensaje de error del asiento: "no queda Martillo 16 oz". */
  name: string;
  quantity: number;
  unitCost?: number;
}
import { InventoryAdjustmentItem } from '../../inventory/entities/inventory-adjustment-item.entity';
import { InventoryAdjustment } from '../../inventory/entities/inventory-adjustment.entity';
import { InventoryPostingService } from '../../inventory/services/inventory-posting.service';
import { DocumentSequencesService } from '../../stores/services/document-sequences.service';
import {
  DocumentType,
  InventoryAdjustmentStatus,
  PriceHistoryChangeType,
  ProductStatus,
  ProductType,
} from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { Brand } from '../entities/brand.entity';
import { Category } from '../entities/category.entity';
import { ProductBarcode } from '../entities/product-barcode.entity';
import { ProductCostHistory } from '../entities/product-cost-history.entity';
import { ProductPriceHistory } from '../entities/product-price-history.entity';
import { ProductVariant } from '../entities/product-variant.entity';
import { ProductVariantTax } from '../entities/product-variant-tax.entity';
import { Product } from '../entities/product.entity';
import { Tax } from '../entities/tax.entity';
import { Unit } from '../entities/unit.entity';
import {
  AddBarcodeInput,
  CreateProductInput,
  CreateProductVariantInput,
  ProductVariantInput,
  UpdateProductInput,
  UpdateProductVariantInput,
} from '../dto/product.input';

/** Lo que hace falta de la tienda para escribir catálogo. */
interface StoreContext {
  storeId: number;
  currencyCode: string;
}

/**
 * La escritura del catálogo.
 *
 * Separado de `ProductsService` porque hace lo contrario: aquel lee y este
 * escribe, y mezclarlos produce el servicio de mil líneas donde una consulta de
 * listado convive con la transacción que mueve inventario.
 *
 * Tres reglas gobiernan todo lo que hay aquí:
 *
 * - **El precio y el SKU viven en la variante, no en el producto.** Un producto
 *   sin variante no se puede vender ni buscar, así que el alta exige al menos
 *   una. El caso corriente es una sola, sin nombre: el producto *es* su
 *   variante.
 * - **Cambiar precio o costo deja histórico.** Sin eso, subir el precio hoy
 *   reescribe la utilidad de todas las ventas pasadas.
 * - **Nada se borra.** Un producto con ventas no se puede eliminar sin llevarse
 *   el historial por delante; se archiva, que lo saca del punto de venta y deja
 *   los reportes intactos.
 */
@Injectable()
export class ProductsWriteService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly inventory: InventoryPostingService,
    private readonly sequences: DocumentSequencesService,
  ) {}

  // ─── Productos ────────────────────────────────────────────────────────────

  /**
   * Da de alta un producto con sus variantes.
   *
   * Va en una transacción porque toca cinco tablas —producto, variantes,
   * códigos, impuestos e inventario— y a medias no sirve: un producto sin
   * variante no se puede vender, y una existencia cargada sobre una variante
   * que no llegó a guardarse es mercadería que aparece de la nada.
   */
  async createProduct(
    scope: TenantScope,
    userId: number,
    input: CreateProductInput,
  ): Promise<SuccessResponse> {
    const ctx = await this.storeContext(scope);
    const needsBranch = input.variants.some((v) => (v.openingStock ?? 0) > 0);
    if (needsBranch && !input.branchUuid) {
      throw new BadRequestException(
        'Para cargar existencia hay que decir en qué sucursal está la mercadería.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const branchId = input.branchUuid
        ? await this.branchId(manager, ctx.storeId, input.branchUuid)
        : null;

      const product = await manager.save(
        manager.create(Product, {
          uuid: uuidv4(),
          storeId: ctx.storeId,
          name: input.name.trim(),
          description: input.description?.trim() || undefined,
          categoryId: input.categoryUuid
            ? await this.categoryId(manager, ctx.storeId, input.categoryUuid)
            : undefined,
          brandId: input.brandUuid
            ? await this.brandId(manager, ctx.storeId, input.brandUuid)
            : undefined,
          productType: input.productType ?? ProductType.PRODUCT,
          status: ProductStatus.ACTIVE,
          hasVariants: input.variants.length > 1,
        }),
      );

      const opening: OpeningLine[] = [];

      for (const [index, variant] of input.variants.entries()) {
        const saved = await this.writeVariant(manager, ctx, {
          product,
          input: variant,
          userId,
          // La primera es la variante por defecto. Alguna tiene que serlo: es
          // la que el punto de venta agrega cuando se escanea el producto y no
          // la variante concreta.
          isDefault: index === 0,
        });

        if ((variant.openingStock ?? 0) > 0) {
          opening.push({
            variantId: saved.id,
            name: saved.name ? `${product.name} ${saved.name}` : product.name,
            quantity: variant.openingStock as number,
            unitCost: variant.costPrice,
          });
        }
      }

      // Una sola carga para todo el producto, no una por variante: es un solo
      // gesto de bodega —"esto es lo que hay"— y merece un solo documento.
      if (opening.length > 0 && branchId) {
        await this.postOpeningStock(manager, {
          storeId: ctx.storeId,
          branchId,
          userId,
          lines: opening,
        });
      }

      return {
        status: 'ok',
        uuid: product.uuid,
        message: `${product.name} quedó en el catálogo.`,
      };
    });
  }

  /** Renombra, reclasifica o archiva un producto. Sus variantes no se tocan. */
  async updateProduct(
    scope: TenantScope,
    input: UpdateProductInput,
  ): Promise<SuccessResponse> {
    const ctx = await this.storeContext(scope);

    return this.dataSource.transaction(async (manager) => {
      const product = await this.ownedProduct(manager, ctx.storeId, input.uuid);

      // La cadena vacía significa "quitar la categoría", y es distinto de no
      // mandar el campo, que significa "dejala como está". Sin esa diferencia
      // no hay forma de desclasificar un producto.
      const categoryId =
        input.categoryUuid === undefined
          ? undefined
          : input.categoryUuid === ''
            ? null
            : await this.categoryId(manager, ctx.storeId, input.categoryUuid);

      const brandId =
        input.brandUuid === undefined
          ? undefined
          : input.brandUuid === ''
            ? null
            : await this.brandId(manager, ctx.storeId, input.brandUuid);

      await manager.update(Product, product.id, {
        ...(input.name !== undefined && { name: input.name.trim() }),
        ...(input.description !== undefined && {
          description: input.description.trim() || undefined,
        }),
        ...(categoryId !== undefined && {
          categoryId: categoryId ?? undefined,
        }),
        ...(brandId !== undefined && { brandId: brandId ?? undefined }),
        ...(input.status !== undefined && { status: input.status }),
      });

      // Archivar el producto archiva sus variantes: dejarlas activas las
      // seguiría mostrando en la rejilla del punto de venta, que es justo lo
      // que se quería evitar.
      if (input.status === ProductStatus.ARCHIVED) {
        await manager.update(
          ProductVariant,
          { productId: product.id },
          { status: ProductStatus.ARCHIVED },
        );
      }

      return {
        status: 'ok',
        uuid: product.uuid,
        message: 'Producto guardado.',
      };
    });
  }

  // ─── Variantes ────────────────────────────────────────────────────────────

  /** Agrega una variante a un producto que ya existe. */
  async createVariant(
    scope: TenantScope,
    userId: number,
    input: CreateProductVariantInput,
  ): Promise<SuccessResponse> {
    const ctx = await this.storeContext(scope);
    if ((input.openingStock ?? 0) > 0 && !input.branchUuid) {
      throw new BadRequestException(
        'Para cargar existencia hay que decir en qué sucursal está la mercadería.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const product = await this.ownedProduct(
        manager,
        ctx.storeId,
        input.productUuid,
      );
      const branchId = input.branchUuid
        ? await this.branchId(manager, ctx.storeId, input.branchUuid)
        : null;

      const variant = await this.writeVariant(manager, ctx, {
        product,
        input,
        userId,
        isDefault: false,
      });

      if ((input.openingStock ?? 0) > 0 && branchId) {
        await this.postOpeningStock(manager, {
          storeId: ctx.storeId,
          branchId,
          userId,
          lines: [
            {
              variantId: variant.id,
              name: variant.name
                ? `${product.name} ${variant.name}`
                : product.name,
              quantity: input.openingStock as number,
              unitCost: input.costPrice,
            },
          ],
        });
      }

      // Con dos o más, el producto pasa a tener variantes de verdad y la
      // pantalla deja de tratarlo como un producto simple.
      await manager.update(Product, product.id, { hasVariants: true });

      return {
        status: 'ok',
        uuid: variant.uuid,
        message: 'Variante agregada.',
      };
    });
  }

  /**
   * Cambia una variante.
   *
   * El precio y el costo dejan fila en su histórico **antes** de escribirse: es
   * lo que hace que el reporte de utilidad de marzo siga diciendo lo que decía
   * en marzo aunque el precio haya subido dos veces desde entonces.
   */
  async updateVariant(
    scope: TenantScope,
    userId: number,
    input: UpdateProductVariantInput,
  ): Promise<SuccessResponse> {
    const ctx = await this.storeContext(scope);

    return this.dataSource.transaction(async (manager) => {
      const variant = await manager.findOne(ProductVariant, {
        where: { uuid: input.uuid, storeId: ctx.storeId },
      });
      if (!variant) {
        throw new NotFoundException(`Variante ${input.uuid} no encontrada`);
      }

      if (input.sku && input.sku !== variant.sku) {
        await this.assertSkuFree(manager, ctx.storeId, input.sku);
      }

      const oldPrice = Number(variant.basePrice);
      const oldCost = Number(variant.costPrice);

      if (input.basePrice !== undefined && input.basePrice !== oldPrice) {
        await manager.insert(ProductPriceHistory, {
          uuid: uuidv4(),
          storeId: ctx.storeId,
          productVariantId: variant.id,
          oldPrice,
          newPrice: input.basePrice,
          currencyCode: ctx.currencyCode,
          changeType: PriceHistoryChangeType.UPDATE,
          reason: input.priceReason?.trim(),
          effectiveFrom: new Date(),
          createdBy: userId,
        });
      }

      if (input.costPrice !== undefined && input.costPrice !== oldCost) {
        await manager.insert(ProductCostHistory, {
          uuid: uuidv4(),
          storeId: ctx.storeId,
          productVariantId: variant.id,
          oldCost,
          newCost: input.costPrice,
          currencyCode: ctx.currencyCode,
          effectiveFrom: new Date(),
          sourceType: 'MANUAL',
          reason: input.priceReason?.trim(),
          createdBy: userId,
        });
      }

      await manager.update(ProductVariant, variant.id, {
        ...(input.sku !== undefined && { sku: input.sku.trim().toUpperCase() }),
        ...(input.name !== undefined && {
          name: input.name.trim() || undefined,
        }),
        ...(input.basePrice !== undefined && { basePrice: input.basePrice }),
        ...(input.costPrice !== undefined && { costPrice: input.costPrice }),
        ...(input.status !== undefined && { status: input.status }),
        ...(input.unitUuid !== undefined && {
          unitId: input.unitUuid
            ? await this.unitId(manager, ctx.storeId, input.unitUuid)
            : undefined,
        }),
      });

      if (input.taxUuids !== undefined) {
        await this.setVariantTaxes(
          manager,
          ctx.storeId,
          variant.id,
          input.taxUuids,
        );
      }

      // Solo una variante puede ser la de por defecto: se quita a las demás
      // antes de ponérsela a esta, o el punto de venta tendría dos candidatas
      // y elegiría por orden de fila.
      if (input.isDefault === true) {
        await manager.update(
          ProductVariant,
          { productId: variant.productId },
          { isDefault: false },
        );
        await manager.update(ProductVariant, variant.id, { isDefault: true });
      }

      return {
        status: 'ok',
        uuid: variant.uuid,
        message: 'Variante guardada.',
      };
    });
  }

  // ─── Códigos de barras ────────────────────────────────────────────────────

  /**
   * Agrega un código a una variante.
   *
   * El único por tienda lo garantiza el índice del esquema; aquí se comprueba
   * antes solo para poder decir a qué producto pertenece el código repetido,
   * que es lo que el dueño necesita saber para resolverlo.
   */
  async addBarcode(
    scope: TenantScope,
    input: AddBarcodeInput,
  ): Promise<SuccessResponse> {
    const ctx = await this.storeContext(scope);

    return this.dataSource.transaction(async (manager) => {
      const variant = await manager.findOne(ProductVariant, {
        where: { uuid: input.variantUuid, storeId: ctx.storeId },
      });
      if (!variant) {
        throw new NotFoundException(
          `Variante ${input.variantUuid} no encontrada`,
        );
      }

      const code = input.barcode.trim();
      await this.assertBarcodeFree(manager, ctx.storeId, code);

      const isFirst =
        (await manager.count(ProductBarcode, {
          where: { productVariantId: variant.id },
        })) === 0;
      const isPrimary = input.isPrimary ?? isFirst;

      if (isPrimary) {
        await manager.update(
          ProductBarcode,
          { productVariantId: variant.id },
          { isPrimary: false },
        );
      }

      const barcode = await manager.save(
        manager.create(ProductBarcode, {
          uuid: uuidv4(),
          storeId: ctx.storeId,
          productVariantId: variant.id,
          barcode: code,
          label: input.label?.trim(),
          isPrimary,
        }),
      );

      return { status: 'ok', uuid: barcode.uuid, message: 'Código agregado.' };
    });
  }

  /**
   * Quita un código.
   *
   * Este sí se borra, y es la excepción: un código no es un hecho contable, es
   * una etiqueta de cartón que el proveedor cambió. Dejarlo desactivado
   * seguiría ocupando el índice único y el código nuevo del mismo producto no
   * podría registrarse.
   */
  async removeBarcode(
    scope: TenantScope,
    uuid: string,
  ): Promise<SuccessResponse> {
    const ctx = await this.storeContext(scope);

    return this.dataSource.transaction(async (manager) => {
      const barcode = await manager.findOne(ProductBarcode, {
        where: { uuid, storeId: ctx.storeId },
      });
      if (!barcode) throw new NotFoundException(`Código ${uuid} no encontrado`);

      await manager.delete(ProductBarcode, { id: barcode.id });

      // Si se fue el principal, otro toma su lugar: una variante con tres
      // códigos y ninguno principal no tiene cuál mostrar ni cuál imprimir.
      if (barcode.isPrimary) {
        const [next] = await manager.find(ProductBarcode, {
          where: { productVariantId: barcode.productVariantId },
          order: { id: 'ASC' },
          take: 1,
        });
        if (next) {
          await manager.update(ProductBarcode, next.id, { isPrimary: true });
        }
      }

      return { status: 'ok', uuid, message: 'Código quitado.' };
    });
  }

  /** Marca cuál de los códigos de la variante es el principal. */
  async setPrimaryBarcode(
    scope: TenantScope,
    uuid: string,
  ): Promise<SuccessResponse> {
    const ctx = await this.storeContext(scope);

    return this.dataSource.transaction(async (manager) => {
      const barcode = await manager.findOne(ProductBarcode, {
        where: { uuid, storeId: ctx.storeId },
      });
      if (!barcode) throw new NotFoundException(`Código ${uuid} no encontrado`);

      await manager.update(
        ProductBarcode,
        { productVariantId: barcode.productVariantId },
        { isPrimary: false },
      );
      await manager.update(ProductBarcode, barcode.id, { isPrimary: true });

      return { status: 'ok', uuid, message: 'Código principal cambiado.' };
    });
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  /**
   * Escribe una variante entera: la fila, sus impuestos, sus códigos y su
   * existencia inicial.
   *
   * Recibe el `EntityManager` de quien la llama y no abre transacción propia:
   * una variante guardada cuyo producto se cayó es una fila huérfana.
   */
  /**
   * Carga la existencia inicial **como un ajuste de inventario con documento**.
   *
   * ## Por qué no basta con mover el saldo
   *
   * Antes esto escribía un movimiento `ADJUSTMENT_IN` suelto, sin documento. El
   * saldo quedaba bien y **la contabilidad no lo veía nunca**: el motor de
   * asientos barre `inventory_adjustments`, y un movimiento sin ajuste que lo
   * respalde es invisible para él. Como cada venta sí abona inventario contra el
   * costo de venta, la cuenta de inventario se hundía en negativo por
   * exactamente el valor de la carga inicial, y el balance subestimaba el activo
   * en la misma cifra.
   *
   * Lo encontró la tienda de demostración: C$ 19 561 de mercadería en bodega
   * contra **−176 478** en los libros, con C$ 196 039 de carga inicial de por
   * medio. Le pasaba a cualquier tienda que cargara su catálogo con existencia y
   * después activara la contabilidad, que es el orden natural.
   *
   * ## Por qué un ajuste y no un asiento propio
   *
   * Porque **es** un ajuste: el sistema dice cero y la realidad dice veinticuatro.
   * El motor ya sabe contabilizarlo —cargo a inventario, abono a la cuenta de
   * ajustes— y el recorrido ya existe con su numeración y su trazabilidad.
   * Inventar un origen nuevo habría duplicado el concepto.
   *
   * De paso resuelve algo que faltaba: hasta ahora **no había forma de saber
   * quién cargó la existencia inicial** ni cuándo. Ahora deja su documento `AJ-`
   * con su motivo, como cualquier otro conteo.
   */
  private async postOpeningStock(
    manager: EntityManager,
    input: {
      storeId: number;
      branchId: number;
      userId: number;
      lines: OpeningLine[];
    },
  ): Promise<void> {
    const adjustmentNumber = await this.sequences.next(
      manager,
      input.storeId,
      input.branchId,
      DocumentType.ADJUSTMENT,
      'AJ-',
    );

    const adjustment = await manager.save(
      manager.create(InventoryAdjustment, {
        uuid: uuidv4(),
        storeId: input.storeId,
        storeBranchId: input.branchId,
        adjustmentNumber,
        status: InventoryAdjustmentStatus.POSTED,
        reason: 'Carga inicial de existencia',
        createdBy: input.userId,
        postedBy: input.userId,
        postedAt: new Date(),
      }),
    );

    for (const line of input.lines) {
      const item = await manager.save(
        manager.create(InventoryAdjustmentItem, {
          adjustmentId: adjustment.id,
          productVariantId: line.variantId,
          // Se rellenan después del asiento, que es quien conoce el saldo real
          // que acaba de bloquear.
          systemQuantity: 0,
          countedQuantity: line.quantity,
          differenceQuantity: 0,
          unitCost: line.unitCost,
          reason: 'Existencia con la que entra al catálogo',
        }),
      );

      // `postCountedAdjustment` y no `postOpeningStock`: recibe la cantidad
      // **contada** y saca la diferencia del saldo que bloquea, así que dos
      // cargas simultáneas de la misma variante no se pisan. Y escribe el
      // movimiento enlazado a su línea, que es lo que le da al asiento de dónde
      // agarrarse.
      const moved = await this.inventory.postCountedAdjustment(manager, {
        storeId: input.storeId,
        storeBranchId: input.branchId,
        productVariantId: line.variantId,
        countedQuantity: line.quantity,
        unitCost: line.unitCost,
        userId: input.userId,
        productName: line.name,
        adjustmentItemId: item.id,
      });

      await manager.update(InventoryAdjustmentItem, item.id, {
        systemQuantity: moved.before,
        differenceQuantity: moved.difference,
      });
    }
  }

  private async writeVariant(
    manager: EntityManager,
    ctx: StoreContext,
    args: {
      product: Product;
      input: ProductVariantInput;
      userId: number;
      isDefault: boolean;
    },
  ): Promise<ProductVariant> {
    const { product, input, userId, isDefault } = args;

    const sku =
      input.sku?.trim().toUpperCase() ??
      (await this.nextSku(manager, ctx.storeId, product.name));
    await this.assertSkuFree(manager, ctx.storeId, sku);

    const variant = await manager.save(
      manager.create(ProductVariant, {
        uuid: uuidv4(),
        storeId: ctx.storeId,
        productId: product.id,
        sku,
        name: input.name?.trim() || undefined,
        basePrice: input.basePrice,
        costPrice: input.costPrice ?? 0,
        unitId: input.unitUuid
          ? await this.unitId(manager, ctx.storeId, input.unitUuid)
          : undefined,
        status: ProductStatus.ACTIVE,
        isDefault,
      }),
    );

    // El precio de alta también deja histórico, con tipo `CREATE`: sin esa
    // primera fila, el histórico de un producto empieza en su primer cambio y
    // no se puede saber con qué precio nació.
    await manager.insert(ProductPriceHistory, {
      uuid: uuidv4(),
      storeId: ctx.storeId,
      productVariantId: variant.id,
      newPrice: input.basePrice,
      currencyCode: ctx.currencyCode,
      changeType: PriceHistoryChangeType.CREATE,
      reason: 'Alta en el catálogo',
      effectiveFrom: new Date(),
      createdBy: userId,
    });

    if (input.taxUuids?.length) {
      await this.setVariantTaxes(
        manager,
        ctx.storeId,
        variant.id,
        input.taxUuids,
      );
    } else {
      // Sin impuestos declarados, el de la tienda.
      //
      // `store_settings.default_tax_id` estaba en la tabla y no lo leía nadie:
      // se podía dejar la tienda configurada con su IVA por defecto y dar de
      // alta cien productos sin ninguno, y el faltante no se nota hasta que se
      // cobra de menos. Si la tienda no tiene uno marcado, no pasa nada.
      await this.applyDefaultTax(manager, ctx.storeId, variant.id);
    }

    for (const [index, code] of (input.barcodes ?? []).entries()) {
      const value = code.barcode.trim();
      await this.assertBarcodeFree(manager, ctx.storeId, value);
      await manager.insert(ProductBarcode, {
        uuid: uuidv4(),
        storeId: ctx.storeId,
        productVariantId: variant.id,
        barcode: value,
        label: code.label?.trim(),
        isPrimary: index === 0,
      });
    }

    return variant;
  }

  /**
   * Le pone a la variante el impuesto por defecto de la tienda, si hay uno.
   *
   * Solo se aplica al **alta** y solo cuando no vienen impuestos declarados:
   * en una edición, no declarar impuestos significa dejarlos como estaban, y
   * quitar uno a mano no puede deshacerse solo en el siguiente guardado.
   */
  private async applyDefaultTax(
    manager: EntityManager,
    storeId: number,
    variantId: number,
  ): Promise<void> {
    const [row] = await manager.query<Array<{ id: string }>>(
      `SELECT t.id::text AS id
         FROM store_settings cfg
         JOIN taxes t ON t.id = cfg.default_tax_id AND t.is_active = true
        WHERE cfg.store_id = $1`,
      [storeId],
    );
    if (!row) return;

    await manager.insert(ProductVariantTax, {
      productVariantId: variantId,
      taxId: Number(row.id),
    });
  }

  /** Reemplaza los impuestos de la variante por los que llegan. */
  private async setVariantTaxes(
    manager: EntityManager,
    storeId: number,
    variantId: number,
    taxUuids: string[],
  ): Promise<void> {
    await manager.delete(ProductVariantTax, { productVariantId: variantId });
    if (!taxUuids.length) return;

    const taxes = await manager.find(Tax, {
      where: { uuid: In(taxUuids), storeId },
    });
    if (taxes.length !== taxUuids.length) {
      throw new NotFoundException(
        'Alguno de los impuestos no existe en esta tienda.',
      );
    }

    for (const tax of taxes) {
      await manager.insert(ProductVariantTax, {
        productVariantId: variantId,
        taxId: tax.id,
      });
    }
  }

  /**
   * Un SKU a partir del nombre: `Cemento Canal 42.5kg` → `CEMENTO-CANAL-1`.
   *
   * El sufijo numérico sale de cuántas variantes tiene ya la tienda con esa
   * raíz. No pretende ser bonito: pretende que el producto **tenga** SKU, que
   * es lo que hace que se pueda buscar de memoria en el mostrador. Quien
   * quiera el suyo lo manda en la entrada.
   */
  private async nextSku(
    manager: EntityManager,
    storeId: number,
    productName: string,
  ): Promise<string> {
    const root =
      productName
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .split('-')
        .slice(0, 2)
        .join('-')
        .slice(0, 40) || 'ITEM';

    const [row] = await manager.query<Array<{ total: string }>>(
      `SELECT count(*) AS total FROM product_variants
        WHERE store_id = $1 AND sku LIKE $2`,
      [storeId, `${root}-%`],
    );

    let candidate = `${root}-${Number(row.total) + 1}`;
    let attempt = Number(row.total) + 1;
    // El conteo puede quedarse corto si alguien borró en medio: se avanza hasta
    // encontrar uno libre en vez de reventar contra el índice único.
    while (
      await manager.exists(ProductVariant, {
        where: { storeId, sku: candidate },
        withDeleted: true,
      })
    ) {
      attempt += 1;
      candidate = `${root}-${attempt}`;
    }
    return candidate;
  }

  private async assertSkuFree(
    manager: EntityManager,
    storeId: number,
    sku: string,
  ): Promise<void> {
    const taken = await manager.findOne(ProductVariant, {
      where: { storeId, sku: sku.trim().toUpperCase() },
      relations: { product: true },
      withDeleted: true,
    });
    if (taken) {
      throw new ConflictException(
        `El SKU ${sku} ya lo usa ${taken.product?.name ?? 'otro producto'}.`,
      );
    }
  }

  private async assertBarcodeFree(
    manager: EntityManager,
    storeId: number,
    barcode: string,
  ): Promise<void> {
    const taken = await manager.findOne(ProductBarcode, {
      where: { storeId, barcode },
      relations: { productVariant: { product: true } },
    });
    if (taken) {
      throw new ConflictException(
        `El código ${barcode} ya está en ${taken.productVariant?.product?.name ?? 'otro producto'}. Un código no puede resolver a dos productos.`,
      );
    }
  }

  private async ownedProduct(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<Product> {
    const product = await manager.findOne(Product, {
      where: { uuid, storeId },
    });
    if (!product) throw new NotFoundException(`Producto ${uuid} no encontrado`);
    return product;
  }

  private async categoryId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const category = await manager.findOne(Category, {
      where: { uuid, storeId },
    });
    if (!category)
      throw new NotFoundException(`Categoría ${uuid} no encontrada`);
    return category.id;
  }

  private async brandId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const brand = await manager.findOne(Brand, { where: { uuid, storeId } });
    if (!brand) throw new NotFoundException(`Marca ${uuid} no encontrada`);
    return brand.id;
  }

  private async unitId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const unit = await manager.findOne(Unit, { where: { uuid, storeId } });
    if (!unit) throw new NotFoundException(`Unidad ${uuid} no encontrada`);
    return unit.id;
  }

  private async branchId(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<number> {
    const [row] = await manager.query<Array<{ id: string }>>(
      `SELECT id FROM store_branches
        WHERE uuid = $1 AND store_id = $2 AND deleted_at IS NULL`,
      [uuid, storeId],
    );
    if (!row) throw new NotFoundException(`Sucursal ${uuid} no encontrada`);
    return Number(row.id);
  }

  /**
   * El catálogo se escribe siempre sobre una tienda concreta.
   *
   * `storeUuid` es obligatorio en la entrada y TenantGuard ya lo verificó; si
   * faltara, es que el resolver olvidó el guard. La moneda viene de la misma
   * consulta porque el histórico de precios la necesita en cada fila.
   */
  private async storeContext(scope: TenantScope): Promise<StoreContext> {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar en qué tienda se escribe el catálogo.',
      );
    }
    const [row] = await this.dataSource.query<Array<{ currency_code: string }>>(
      `SELECT currency_code FROM stores WHERE id = $1`,
      [scope.requestedStoreId],
    );
    if (!row) throw new NotFoundException('Tienda no encontrada');
    return { storeId: scope.requestedStoreId, currencyCode: row.currency_code };
  }
}
