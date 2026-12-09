import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchStoresArgs } from '../dto/fetch-stores.args';
import { BusinessType } from '../entities/business-type.entity';
import { Store } from '../entities/store.entity';
import { StoreBranch } from '../entities/store-branch.entity';

/**
 * Servicio de consultas básicas del módulo de tiendas:
 * tiendas, tipos de negocio y sucursales.
 *
 * `Store` no tiene columna `storeId`: su propio `id` es el de la tienda, así
 * que el alcance se aplica sobre la clave primaria. Las entidades hijas
 * (sucursales) sí llevan `storeId` y se filtran por ahí.
 */
@Injectable()
export class StoresService {
  constructor(
    @InjectRepository(Store)
    private readonly storesRepo: Repository<Store>,
    @InjectRepository(BusinessType)
    private readonly businessTypesRepo: Repository<BusinessType>,
    @InjectRepository(StoreBranch)
    private readonly storeBranchesRepo: Repository<StoreBranch>,
  ) {}

  /**
   * Listado paginado de tiendas con búsqueda por nombre/razón social
   * y filtro opcional por estado.
   */
  async findAll(scope: TenantScope, args: FetchStoresArgs) {
    const { page, take, search, status } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera.
    const base: FindOptionsWhere<Store> = { id: In(scope.effectiveStoreIds) };
    if (status) base.status = status;

    const where: FindOptionsWhere<Store> | FindOptionsWhere<Store>[] = search
      ? [
          { ...base, name: ILike(`%${search}%`) },
          { ...base, legalName: ILike(`%${search}%`) },
        ]
      : base;

    const [data, total] = await this.storesRepo.findAndCount({
      where,
      skip,
      take,
      order: { createdAt: 'DESC' },
    });
    const lastPage = Math.ceil(total / take);
    return {
      data,
      total,
      currentPage: page,
      prevPage: page - 1 < 1 ? null : page - 1,
      nextPage: page + 1 > lastPage ? null : page + 1,
      lastPage,
    };
  }

  /**
   * Busca una tienda por su UUID público.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así una
   * tienda ajena devuelve "no encontrada" en lugar de revelar que existe pero
   * no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<Store> {
    const store = await this.storesRepo.findOne({
      where: { uuid, id: In(scope.effectiveStoreIds) },
      relations: { businessType: true, userTenant: true },
    });
    if (!store) {
      throw new NotFoundException(`Tienda ${uuid} no encontrada`);
    }
    return store;
  }

  /**
   * Listado simple (sin paginación) de tipos de negocio.
   *
   * Catálogo global compartido por todas las tiendas: no se acota.
   */
  async findAllBusinessTypes(): Promise<BusinessType[]> {
    return this.businessTypesRepo.find({ order: { name: 'ASC' } });
  }

  /**
   * Listado simple (sin paginación) de sucursales del alcance.
   *
   * La tienda ya no llega como uuid suelto: TenantGuard la verificó y el
   * alcance la trae resuelta, con la ventaja de que si el cliente no manda
   * ninguna se devuelven las sucursales de todas sus tiendas.
   */
  async findBranchesByStore(scope: TenantScope): Promise<StoreBranch[]> {
    return this.storeBranchesRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      // El shell lee `settings.timezone`: sin la relación llegaba siempre
      // null y la zona propia de la sucursal no se usaba nunca.
      relations: { settings: true },
      order: { name: 'ASC' },
    });
  }
}
