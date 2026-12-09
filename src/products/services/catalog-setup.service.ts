import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { TaxClassification } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { Brand } from '../entities/brand.entity';
import { Category } from '../entities/category.entity';
import { Tax } from '../entities/tax.entity';
import { Unit } from '../entities/unit.entity';
import {
  CreateBrandInput,
  CreateCategoryInput,
  CreateTaxInput,
  CreateUnitInput,
  UpdateCategoryInput,
} from '../dto/catalog-setup.input';
import { assertClassificationMatchesRate } from '../tax-classification.rules';

/** `Bebidas y jugos` → `BEBIDAS-Y-JUGOS`. */
const toCode = (value: string, max = 40): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, max) || 'GENERAL';

/**
 * Las listas de las que cuelga un producto: categoría, unidad, marca e
 * impuesto.
 *
 * Servicio aparte del de productos porque son otra cosa: se crean una vez, casi
 * no cambian, y no tienen transacción ni histórico. Meterlas en
 * `ProductsWriteService` sería el primer paso hacia el servicio de mil líneas.
 *
 * Todas se **desactivan**, ninguna se borra: los productos que las usan
 * seguirían apuntando a ellas, y una categoría borrada deja el catálogo con un
 * hueco que nadie sabe rellenar.
 */
@Injectable()
export class CatalogSetupService {
  constructor(
    @InjectRepository(Category)
    private readonly categoryRepo: Repository<Category>,
    @InjectRepository(Unit)
    private readonly unitRepo: Repository<Unit>,
    @InjectRepository(Brand)
    private readonly brandRepo: Repository<Brand>,
    @InjectRepository(Tax)
    private readonly taxRepo: Repository<Tax>,
  ) {}

  // ─── Categorías ───────────────────────────────────────────────────────────

  async createCategory(
    scope: TenantScope,
    input: CreateCategoryInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const name = input.name.trim();
    const code = (input.code?.trim() || toCode(name)).toUpperCase();

    if (await this.categoryRepo.exists({ where: { storeId, name } })) {
      throw new ConflictException(`Ya hay una categoría llamada ${name}.`);
    }
    if (await this.categoryRepo.exists({ where: { storeId, code } })) {
      throw new ConflictException(
        `Ya hay una categoría con el código ${code}.`,
      );
    }

    const parentId = input.parentUuid
      ? await this.categoryId(storeId, input.parentUuid)
      : undefined;

    const category = await this.categoryRepo.save(
      this.categoryRepo.create({
        uuid: uuidv4(),
        storeId,
        name,
        code,
        description: input.description?.trim(),
        parentId,
        isActive: true,
      }),
    );

    return {
      status: 'ok',
      uuid: category.uuid,
      message: `Categoría ${name} creada.`,
    };
  }

  async updateCategory(
    scope: TenantScope,
    input: UpdateCategoryInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const category = await this.categoryRepo.findOne({
      where: { uuid: input.uuid, storeId },
    });
    if (!category) {
      throw new NotFoundException(`Categoría ${input.uuid} no encontrada`);
    }

    const name = input.name?.trim();
    const code = input.code?.trim().toUpperCase();

    if (name && name !== category.name) {
      if (await this.categoryRepo.exists({ where: { storeId, name } })) {
        throw new ConflictException(`Ya hay una categoría llamada ${name}.`);
      }
    }
    if (code && code !== category.code) {
      if (await this.categoryRepo.exists({ where: { storeId, code } })) {
        throw new ConflictException(
          `Ya hay una categoría con el código ${code}.`,
        );
      }
    }

    await this.categoryRepo.update(category.id, {
      ...(name !== undefined && { name }),
      ...(code !== undefined && { code }),
      ...(input.isActive !== undefined && { isActive: input.isActive }),
    });

    return {
      status: 'ok',
      uuid: category.uuid,
      message: 'Categoría guardada.',
    };
  }

  // ─── Unidades ─────────────────────────────────────────────────────────────

  async createUnit(
    scope: TenantScope,
    input: CreateUnitInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const code = input.code.trim().toUpperCase();

    if (await this.unitRepo.exists({ where: { storeId, code } })) {
      throw new ConflictException(`Ya hay una unidad con el código ${code}.`);
    }

    const unit = await this.unitRepo.save(
      this.unitRepo.create({
        uuid: uuidv4(),
        storeId,
        name: input.name.trim(),
        code,
        // Sin abreviatura se usa el código en minúscula: es lo que se imprime
        // junto a la cantidad, y "UND" en mayúsculas grita en cada línea.
        abbreviation: input.abbreviation?.trim() || code.toLowerCase(),
        decimalAllowed: input.decimalAllowed ?? false,
        isActive: true,
      }),
    );

    return {
      status: 'ok',
      uuid: unit.uuid,
      message: `Unidad ${unit.name} creada.`,
    };
  }

  // ─── Marcas ───────────────────────────────────────────────────────────────

  async createBrand(
    scope: TenantScope,
    input: CreateBrandInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const name = input.name.trim();
    const code = (input.code?.trim() || toCode(name)).toUpperCase();

    if (await this.brandRepo.exists({ where: { storeId, name } })) {
      throw new ConflictException(`Ya hay una marca llamada ${name}.`);
    }

    const brand = await this.brandRepo.save(
      this.brandRepo.create({
        uuid: uuidv4(),
        storeId,
        name,
        code,
        isActive: true,
      }),
    );

    return { status: 'ok', uuid: brand.uuid, message: `Marca ${name} creada.` };
  }

  // ─── Impuestos ────────────────────────────────────────────────────────────

  /**
   * Crea un impuesto.
   *
   * La tasa entra en fracción (`0.15`, no `15`) porque es como la guarda el
   * esquema y como la usa el cálculo de la venta. La pantalla convierte; el
   * servidor no adivina si un `15` es quince por ciento o mil quinientos.
   */
  async createTax(
    scope: TenantScope,
    input: CreateTaxInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const code = input.code.trim().toUpperCase();
    const classification = input.classification ?? TaxClassification.GRAVADO;
    assertClassificationMatchesRate(classification, input.rate);

    if (await this.taxRepo.exists({ where: { storeId, code } })) {
      throw new ConflictException(`Ya hay un impuesto con el código ${code}.`);
    }

    const tax = await this.taxRepo.save(
      this.taxRepo.create({
        uuid: uuidv4(),
        storeId,
        name: input.name.trim(),
        code,
        rate: input.rate,
        classification,
        isInclusive: input.isInclusive ?? false,
        isActive: true,
      }),
    );

    return {
      status: 'ok',
      uuid: tax.uuid,
      message: `Impuesto ${tax.name} creado.`,
    };
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  private async categoryId(storeId: number, uuid: string): Promise<number> {
    const category = await this.categoryRepo.findOne({
      where: { uuid, storeId },
    });
    if (!category)
      throw new NotFoundException(`Categoría ${uuid} no encontrada`);
    return category.id;
  }

  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar en qué tienda se crea.',
      );
    }
    return scope.requestedStoreId;
  }
}
