import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchExpensesArgs } from '../dto/fetch-expenses.args';
import { ExpenseCategory } from '../entities/expense-category.entity';
import { Expense } from '../entities/expense.entity';

/**
 * Servicio de gastos.
 * Solo expone consultas de lectura (sin mutaciones por ahora).
 */
@Injectable()
export class ExpensesService {
  constructor(
    @InjectRepository(Expense)
    private readonly expenseRepo: Repository<Expense>,
    @InjectRepository(ExpenseCategory)
    private readonly expenseCategoryRepo: Repository<ExpenseCategory>,
  ) {}

  /** Listado paginado de gastos con búsqueda y filtros opcionales. */
  async findAll(scope: TenantScope, args: FetchExpensesArgs) {
    const { page, take, search, status } = args;
    const skip = (page - 1) * take;

    // El alcance va primero y no es negociable: cualquier filtro posterior
    // acota dentro de las tiendas del usuario, nunca fuera.
    const baseWhere: FindOptionsWhere<Expense> = {
      storeId: In(scope.effectiveStoreIds),
    };
    if (status) baseWhere.status = status;

    const where = search
      ? [
          { ...baseWhere, expenseNumber: ILike(`%${search}%`) },
          { ...baseWhere, description: ILike(`%${search}%`) },
          { ...baseWhere, vendorReference: ILike(`%${search}%`) },
        ]
      : baseWhere;

    const [data, total] = await this.expenseRepo.findAndCount({
      where,
      relations: { store: true, storeBranch: true, supplier: true },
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
   * Obtiene un gasto por su uuid con sus relaciones directas.
   *
   * El alcance entra en el `where`, no en una comprobación posterior: así un
   * gasto de otra tienda devuelve "no encontrado" en lugar de revelar que
   * existe pero no es accesible.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<Expense> {
    const expense = await this.expenseRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: {
        store: true,
        storeBranch: true,
        supplier: true,
        employee: true,
        items: { expenseCategory: true },
        payments: true,
      },
    });
    if (!expense) {
      throw new NotFoundException(`Gasto ${uuid} no encontrado`);
    }
    return expense;
  }

  /** Listado simple de categorías de gasto del alcance. */
  async findAllCategories(scope: TenantScope): Promise<ExpenseCategory[]> {
    return this.expenseCategoryRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { name: 'ASC' },
    });
  }
}
