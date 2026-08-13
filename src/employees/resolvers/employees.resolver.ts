import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { FetchEmployeesArgs } from '../dto/fetch-employees.args';
import { Department } from '../entities/department.entity';
import { Employee } from '../entities/employee.entity';
import { Position } from '../entities/position.entity';
import { EmployeesPaginated } from '../models/employees';
import { EmployeesService } from '../services/employees.service';

/** Resolver de consultas del módulo de empleados. */
@Resolver(() => Employee)
export class EmployeesResolver {
  constructor(private readonly employeesService: EmployeesService) {}

  /** Lista paginada de empleados de una tienda. */
  @UseGuards(GqlAuthGuard)
  @Query(() => EmployeesPaginated, { name: 'employees' })
  employees(@Args() args: FetchEmployeesArgs): Promise<EmployeesPaginated> {
    return this.employeesService.findAll(args);
  }

  /** Empleado por UUID público. */
  @UseGuards(GqlAuthGuard)
  @Query(() => Employee, { name: 'employee' })
  employee(
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<Employee> {
    return this.employeesService.findOne(uuid);
  }

  /** Departamentos de una tienda. */
  @UseGuards(GqlAuthGuard)
  @Query(() => [Department], { name: 'departments' })
  departments(
    @Args('storeUuid', { type: () => String }) storeUuid: string,
  ): Promise<Department[]> {
    return this.employeesService.findAllDepartments(storeUuid);
  }

  /** Puestos de una tienda. */
  @UseGuards(GqlAuthGuard)
  @Query(() => [Position], { name: 'positions' })
  positions(
    @Args('storeUuid', { type: () => String }) storeUuid: string,
  ): Promise<Position[]> {
    return this.employeesService.findAllPositions(storeUuid);
  }
}
