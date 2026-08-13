import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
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
  async findAll(args: FetchExpensesArgs) {
    const { page, take, search, status, storeUuid } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<Expense> = {};
    if (status) baseWhere.status = status;
    if (storeUuid) baseWhere.store = { uuid: storeUuid };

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

  /** Obtiene un gasto por su uuid con sus relaciones directas. */
  async findOne(uuid: string): Promise<Expense> {
    const expense = await this.expenseRepo.findOne({
      where: { uuid },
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

  /** Listado simple de categorías de gasto (filtrable por tienda). */
  async findAllCategories(storeUuid?: string): Promise<ExpenseCategory[]> {
    return this.expenseCategoryRepo.find({
      where: storeUuid ? { store: { uuid: storeUuid } } : {},
      order: { name: 'ASC' },
    });
  }
}
