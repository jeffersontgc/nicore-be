import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, In, Repository } from 'typeorm';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchEmployeesArgs } from '../dto/fetch-employees.args';
import { Department } from '../entities/department.entity';
import { Employee } from '../entities/employee.entity';
import { Position } from '../entities/position.entity';

/**
 * Servicio de empleados: consultas básicas de lectura para
 * empleados, departamentos y puestos de una tienda.
 */
@Injectable()
export class EmployeesService {
  constructor(
    @InjectRepository(Employee)
    private readonly employeeRepo: Repository<Employee>,
    @InjectRepository(Department)
    private readonly departmentRepo: Repository<Department>,
    @InjectRepository(Position)
    private readonly positionRepo: Repository<Position>,
  ) {}

  /**
   * Lista paginada de empleados, con búsqueda opcional.
   *
   * El `storeUuid` sigue llegando en los argumentos —es como el cliente elige
   * la tienda que quiere ver— pero quien lo traduce a un id es TenantGuard,
   * después de verificar que esa tienda sea del usuario. Aquí solo se aplica
   * el alcance ya resuelto.
   */
  async findAll(scope: TenantScope, args: FetchEmployeesArgs) {
    const { page, take, search, status } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<Employee> = {
      storeId: In(scope.effectiveStoreIds),
      ...(status ? { status } : {}),
    };

    const where: FindOptionsWhere<Employee> | FindOptionsWhere<Employee>[] =
      search
        ? [
            { ...baseWhere, firstname: ILike(`%${search}%`) },
            { ...baseWhere, lastname: ILike(`%${search}%`) },
            { ...baseWhere, employeeCode: ILike(`%${search}%`) },
          ]
        : baseWhere;

    const [data, total] = await this.employeeRepo.findAndCount({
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
   * Obtiene un empleado por su UUID público.
   *
   * El alcance entra en el `where` y no en una comprobación posterior: un
   * empleado de otra tienda responde "no encontrado" en lugar de revelar que
   * existe pero pertenece a otro negocio.
   */
  async findOne(scope: TenantScope, uuid: string): Promise<Employee> {
    const employee = await this.employeeRepo.findOne({
      where: { uuid, storeId: In(scope.effectiveStoreIds) },
      relations: { store: true },
    });
    if (!employee) {
      throw new NotFoundException(`Empleado ${uuid} no encontrado`);
    }
    return employee;
  }

  /** Lista los departamentos del alcance. */
  async findAllDepartments(scope: TenantScope): Promise<Department[]> {
    return this.departmentRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      order: { name: 'ASC' },
    });
  }

  /** Lista los puestos del alcance. */
  async findAllPositions(scope: TenantScope): Promise<Position[]> {
    return this.positionRepo.find({
      where: { storeId: In(scope.effectiveStoreIds) },
      relations: { department: true },
      order: { name: 'ASC' },
    });
  }
}
