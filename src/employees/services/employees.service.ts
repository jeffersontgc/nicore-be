import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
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

  /** Lista paginada de empleados de una tienda, con búsqueda opcional. */
  async findAll(args: FetchEmployeesArgs) {
    const { page, take, search, storeUuid, status } = args;
    const skip = (page - 1) * take;

    const baseWhere: FindOptionsWhere<Employee> = {
      store: { uuid: storeUuid },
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

  /** Obtiene un empleado por su UUID público. */
  async findOne(uuid: string): Promise<Employee> {
    const employee = await this.employeeRepo.findOne({
      where: { uuid },
      relations: { store: true },
    });
    if (!employee) {
      throw new NotFoundException(`Empleado ${uuid} no encontrado`);
    }
    return employee;
  }

  /** Lista los departamentos de una tienda. */
  async findAllDepartments(storeUuid: string): Promise<Department[]> {
    return this.departmentRepo.find({
      where: { store: { uuid: storeUuid } },
      order: { name: 'ASC' },
    });
  }

  /** Lista los puestos de una tienda. */
  async findAllPositions(storeUuid: string): Promise<Position[]> {
    return this.positionRepo.find({
      where: { store: { uuid: storeUuid } },
      relations: { department: true },
      order: { name: 'ASC' },
    });
  }
}
