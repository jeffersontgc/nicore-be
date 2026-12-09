import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';

import { TenantScope } from '../../common/tenant/tenant-scope';
import { ProductVariant } from '../../products/entities/product-variant.entity';
import { requireWithholdableCode } from '../../stores/fiscal/ir-withholding.rules';
import { SupplierStatus, SupplierType } from '../../utils/enums';
import { SuccessResponse } from '../../utils/models/success';
import { resolveTaxIdChange, resolveTaxIdForCreate } from '../../utils/ruc';
import { Supplier } from '../entities/supplier.entity';
import { SupplierAddress } from '../entities/supplier-address.entity';
import { SupplierContact } from '../entities/supplier-contact.entity';
import { SupplierProduct } from '../entities/supplier-product.entity';
import {
  CreateSupplierInput,
  SupplierAddressInput,
  SupplierContactInput,
  SupplierProductInput,
  UpdateSupplierInput,
} from '../dto/supplier.input';

/** `Distribuidora La Unión` → `DISTRIBUIDORA-LA`. */
const toCode = (value: string, words = 2, max = 40): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .split('-')
    .slice(0, words)
    .join('-')
    .slice(0, max) || 'PROV';

/**
 * La escritura de proveedores.
 *
 * Separado de `SuppliersService`, que solo lee, y de `SupplierAccountService`,
 * que solo mueve saldo. Este maneja la ficha: el proveedor, sus contactos, sus
 * direcciones y qué productos surte.
 *
 * **Nada se borra, salvo lo accesorio.** El proveedor se bloquea —sus facturas
 * y su estado de cuenta siguen existiendo—; los contactos, las direcciones y
 * los productos sí se quitan, porque son datos de agenda y no hechos contables.
 */
@Injectable()
export class SuppliersWriteService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // ─── Proveedor ────────────────────────────────────────────────────────────

  async create(
    scope: TenantScope,
    input: CreateSupplierInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const name = this.assertName(input);
    const code = (input.supplierCode?.trim() || toCode(name)).toUpperCase();

    return this.dataSource.transaction(async (manager) => {
      const taken = await manager.findOne(Supplier, {
        where: { storeId, supplierCode: code },
      });
      if (taken) {
        throw new ConflictException(
          `Ya hay un proveedor con el código ${code}.`,
        );
      }

      const supplier = await manager.save(
        manager.create(Supplier, {
          uuid: uuidv4(),
          storeId,
          type: input.type ?? SupplierType.BUSINESS,
          businessName: input.businessName?.trim() || undefined,
          firstname: input.firstname?.trim() || undefined,
          lastname: input.lastname?.trim() || undefined,
          supplierCode: code,
          taxId: resolveTaxIdForCreate(input.taxId),
          fiscalRegime: input.fiscalRegime,
          irWithholdingCode: input.irWithholdingCode
            ? requireWithholdableCode(input.irWithholdingCode).code
            : undefined,
          isIrWithholdingExempt: input.isIrWithholdingExempt ?? false,
          email: input.email?.trim() || undefined,
          phone: input.phone?.trim() || undefined,
          status: SupplierStatus.ACTIVE,
          paymentTermsDays: input.paymentTermsDays ?? 0,
          creditLimit: input.creditLimit ?? 0,
          notes: input.notes?.trim() || undefined,
        }),
      );

      return {
        status: 'ok',
        uuid: supplier.uuid,
        message: `${name} quedó registrado.`,
      };
    });
  }

  async update(
    scope: TenantScope,
    input: UpdateSupplierInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const supplier = await this.owned(manager, storeId, input.uuid);

      // Vacío se guarda como `null`, no como `undefined`: `undefined` lo ignora
      // TypeORM, y entonces borrar un correo desde la pantalla no borraría nada.
      const trimmed = (value: string): string | null => value.trim() || null;

      // El parche se arma suelto porque TypeORM no admite `null` en el tipo de
      // una columna declarada opcional, aunque la columna sí lo acepte y sea la
      // única forma de vaciarla.
      const taxIdChange = resolveTaxIdChange(input.taxId, supplier.taxId);

      const patch: Record<string, unknown> = {
        ...(input.businessName !== undefined && {
          businessName: trimmed(input.businessName),
        }),
        ...(input.firstname !== undefined && {
          firstname: trimmed(input.firstname),
        }),
        ...(input.lastname !== undefined && {
          lastname: trimmed(input.lastname),
        }),
        ...(taxIdChange.changed && { taxId: taxIdChange.value }),
        ...(input.fiscalRegime !== undefined && {
          fiscalRegime: input.fiscalRegime,
        }),
        ...(input.irWithholdingCode !== undefined && {
          // `null` o vacío = volver al código automático.
          irWithholdingCode: input.irWithholdingCode
            ? requireWithholdableCode(input.irWithholdingCode).code
            : null,
        }),
        ...(input.isIrWithholdingExempt != null && {
          isIrWithholdingExempt: input.isIrWithholdingExempt,
        }),
        ...(input.email !== undefined && { email: trimmed(input.email) }),
        ...(input.phone !== undefined && { phone: trimmed(input.phone) }),
        ...(input.paymentTermsDays !== undefined && {
          paymentTermsDays: input.paymentTermsDays,
        }),
        ...(input.creditLimit !== undefined && {
          creditLimit: input.creditLimit,
        }),
        ...(input.status !== undefined && { status: input.status }),
        ...(input.notes !== undefined && { notes: trimmed(input.notes) }),
      };

      await manager.update(Supplier, supplier.id, patch);

      return {
        status: 'ok',
        uuid: supplier.uuid,
        message: 'Proveedor guardado.',
      };
    });
  }

  // ─── Contactos ────────────────────────────────────────────────────────────

  /**
   * Agrega una persona de contacto.
   *
   * El primero es el principal aunque nadie lo marque: con un solo contacto,
   * preguntar cuál es el principal es una pregunta sin alternativa.
   */
  async addContact(
    scope: TenantScope,
    input: SupplierContactInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const supplier = await this.owned(manager, storeId, input.supplierUuid);

      const isFirst =
        (await manager.count(SupplierContact, {
          where: { supplierId: supplier.id },
        })) === 0;
      const isPrimary = input.isPrimary ?? isFirst;

      if (isPrimary) {
        await manager.update(
          SupplierContact,
          { supplierId: supplier.id },
          { isPrimary: false },
        );
      }

      const contact = await manager.save(
        manager.create(SupplierContact, {
          uuid: uuidv4(),
          supplierId: supplier.id,
          firstname: input.firstname.trim(),
          lastname: input.lastname?.trim() || undefined,
          position: input.position?.trim() || undefined,
          email: input.email?.trim() || undefined,
          phone: input.phone?.trim() || undefined,
          isPrimary,
        }),
      );

      return {
        status: 'ok',
        uuid: contact.uuid,
        message: 'Contacto agregado.',
      };
    });
  }

  async removeContact(
    scope: TenantScope,
    uuid: string,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const [row] = await manager.query<
        Array<{ id: string; sid: string; primary: boolean }>
      >(
        `SELECT c.id, c.supplier_id AS sid, c.is_primary AS primary
           FROM supplier_contacts c
           JOIN suppliers s ON s.id = c.supplier_id
          WHERE c.uuid = $1 AND s.store_id = $2`,
        [uuid, storeId],
      );
      if (!row) throw new NotFoundException(`Contacto ${uuid} no encontrado`);

      await manager.delete(SupplierContact, { id: Number(row.id) });

      // Si se fue el principal, otro toma su lugar: una agenda con tres
      // contactos y ninguno principal no dice a quién llamar.
      if (row.primary) {
        const [next] = await manager.find(SupplierContact, {
          where: { supplierId: Number(row.sid) },
          order: { id: 'ASC' },
          take: 1,
        });
        if (next) {
          await manager.update(SupplierContact, next.id, { isPrimary: true });
        }
      }

      return { status: 'ok', uuid, message: 'Contacto quitado.' };
    });
  }

  // ─── Direcciones ──────────────────────────────────────────────────────────

  async addAddress(
    scope: TenantScope,
    input: SupplierAddressInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const supplier = await this.owned(manager, storeId, input.supplierUuid);

      const address = await manager.save(
        manager.create(SupplierAddress, {
          uuid: uuidv4(),
          supplierId: supplier.id,
          label: input.label?.trim() || undefined,
          address: input.address.trim(),
          city: input.city?.trim() || undefined,
          state: input.state?.trim() || undefined,
          isBilling: input.isBilling ?? false,
          isShipping: input.isShipping ?? false,
        }),
      );

      return {
        status: 'ok',
        uuid: address.uuid,
        message: 'Dirección agregada.',
      };
    });
  }

  async removeAddress(
    scope: TenantScope,
    uuid: string,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const result = await this.dataSource.query<Array<{ id: string }>>(
      `DELETE FROM supplier_addresses a
        USING suppliers s
        WHERE a.supplier_id = s.id AND a.uuid = $1 AND s.store_id = $2
        RETURNING a.id`,
      [uuid, storeId],
    );
    if (result.length === 0) {
      throw new NotFoundException(`Dirección ${uuid} no encontrada`);
    }
    return { status: 'ok', uuid, message: 'Dirección quitada.' };
  }

  // ─── Productos que surte ──────────────────────────────────────────────────

  /**
   * Vincula un producto con este proveedor.
   *
   * Es un `upsert`: volver a vincularlo actualiza el costo y el plazo en vez de
   * fallar. Quien lo hace no está creando un registro nuevo, está corrigiendo
   * el precio que le pasaron esta semana.
   */
  async linkProduct(
    scope: TenantScope,
    input: SupplierProductInput,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);

    return this.dataSource.transaction(async (manager) => {
      const supplier = await this.owned(manager, storeId, input.supplierUuid);
      const variant = await manager.findOne(ProductVariant, {
        where: { uuid: input.variantUuid, storeId },
        relations: { product: true },
      });
      if (!variant) {
        throw new NotFoundException(
          `El producto ${input.variantUuid} no está en el catálogo de esta tienda.`,
        );
      }

      const existing = await manager.findOne(SupplierProduct, {
        where: { supplierId: supplier.id, productVariantId: variant.id },
      });

      if (existing) {
        await manager.update(SupplierProduct, existing.id, {
          ...(input.supplierSku !== undefined && {
            supplierSku: input.supplierSku.trim() || undefined,
          }),
          ...(input.currentCost !== undefined && {
            // El costo anterior se conserva: es lo que permite ver si subió.
            // `numeric` llega como texto desde TypeORM, así que se convierte
            // antes de volver a guardarlo.
            lastCost:
              existing.currentCost === null ||
              existing.currentCost === undefined
                ? undefined
                : Number(existing.currentCost),
            currentCost: input.currentCost,
          }),
          ...(input.minimumOrderQuantity !== undefined && {
            minimumOrderQuantity: input.minimumOrderQuantity,
          }),
          ...(input.leadTimeDays !== undefined && {
            leadTimeDays: input.leadTimeDays,
          }),
          ...(input.isPreferred !== undefined && {
            isPreferred: input.isPreferred,
          }),
          isActive: true,
        });
      } else {
        await manager.insert(SupplierProduct, {
          supplierId: supplier.id,
          productVariantId: variant.id,
          supplierSku: input.supplierSku?.trim() || undefined,
          currentCost: input.currentCost,
          minimumOrderQuantity: input.minimumOrderQuantity,
          leadTimeDays: input.leadTimeDays,
          isPreferred: input.isPreferred ?? false,
          isActive: true,
        });
      }

      // Solo un preferido por producto: dos candidatos al reponer es no tener
      // ninguno.
      if (input.isPreferred === true) {
        await manager.query(
          `UPDATE supplier_products sp
              SET is_preferred = false
             FROM suppliers s
            WHERE sp.supplier_id = s.id
              AND s.store_id = $1
              AND sp.product_variant_id = $2
              AND sp.supplier_id <> $3`,
          [storeId, variant.id, supplier.id],
        );
      }

      return {
        status: 'ok',
        uuid: input.variantUuid,
        message: `${variant.product?.name ?? 'El producto'} quedó vinculado.`,
      };
    });
  }

  async unlinkProduct(
    scope: TenantScope,
    supplierUuid: string,
    variantUuid: string,
  ): Promise<SuccessResponse> {
    const storeId = this.singleStoreId(scope);
    const result = await this.dataSource.query<Array<{ id: string }>>(
      `DELETE FROM supplier_products sp
        USING suppliers s, product_variants v
        WHERE sp.supplier_id = s.id
          AND sp.product_variant_id = v.id
          AND s.uuid = $1 AND v.uuid = $2 AND s.store_id = $3
        RETURNING sp.id`,
      [supplierUuid, variantUuid, storeId],
    );
    if (result.length === 0) {
      throw new NotFoundException('Ese producto no estaba vinculado.');
    }
    return {
      status: 'ok',
      uuid: variantUuid,
      message: 'Producto desvinculado.',
    };
  }

  // ─── Piezas internas ──────────────────────────────────────────────────────

  /**
   * Exige un nombre, de negocio o de persona.
   *
   * Un proveedor sin nombre no se puede elegir en un pedido ni buscar en una
   * lista: el registro existiría y sería inservible.
   */
  private assertName(input: CreateSupplierInput): string {
    const business = input.businessName?.trim();
    const person = [input.firstname, input.lastname]
      .filter(Boolean)
      .join(' ')
      .trim();
    if (!business && !person) {
      throw new BadRequestException(
        'El proveedor necesita un nombre: el del negocio o el de la persona.',
      );
    }
    return business || person;
  }

  private async owned(
    manager: EntityManager,
    storeId: number,
    uuid: string,
  ): Promise<Supplier> {
    const supplier = await manager.findOne(Supplier, {
      where: { uuid, storeId },
    });
    if (!supplier) {
      throw new NotFoundException(`Proveedor ${uuid} no encontrado`);
    }
    return supplier;
  }

  private singleStoreId(scope: TenantScope): number {
    if (!scope.requestedStoreId) {
      throw new BadRequestException(
        'Hace falta indicar en qué tienda se registra el proveedor.',
      );
    }
    return scope.requestedStoreId;
  }
}
