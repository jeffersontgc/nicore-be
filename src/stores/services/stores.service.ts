import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { FetchStoresArgs } from '../dto/fetch-stores.args';
import { BusinessType } from '../entities/business-type.entity';
import { Store } from '../entities/store.entity';
import { StoreBranch } from '../entities/store-branch.entity';

/**
 * Servicio de consultas básicas del módulo de tiendas:
 * tiendas, tipos de negocio y sucursales.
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
  async findAll(args: FetchStoresArgs) {
    const { page, take, search, status } = args;
    const skip = (page - 1) * take;

    const base: FindOptionsWhere<Store> = status ? { status } : {};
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
   */
  async findOne(uuid: string): Promise<Store> {
    const store = await this.storesRepo.findOne({
      where: { uuid },
      relations: { businessType: true, userTenant: true },
    });
    if (!store) {
      throw new NotFoundException(`Tienda ${uuid} no encontrada`);
    }
    return store;
  }

  /**
   * Listado simple (sin paginación) de tipos de negocio.
   */
  async findAllBusinessTypes(): Promise<BusinessType[]> {
    return this.businessTypesRepo.find({ order: { name: 'ASC' } });
  }

  /**
   * Listado simple (sin paginación) de sucursales de una tienda.
   */
  async findBranchesByStore(storeUuid: string): Promise<StoreBranch[]> {
    return this.storeBranchesRepo.find({
      where: { store: { uuid: storeUuid } },
      order: { name: 'ASC' },
    });
  }
}
