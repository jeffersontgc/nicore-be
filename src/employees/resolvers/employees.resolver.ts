import { UseGuards } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { FetchEmployeesArgs } from '../dto/fetch-employees.args';
import { Department } from '../entities/department.entity';
import { Employee } from '../entities/employee.entity';
import { Position } from '../entities/position.entity';
import { EmployeesPaginated } from '../models/employees';
import { EmployeesService } from '../services/employees.service';

/**
 * Resolver de consultas del módulo de empleados.
 *
 * El cliente sigue enviando `storeUuid` —y opcionalmente `tenantUuid`— para
 * elegir qué tienda consulta. TenantGuard verifica que ese par le pertenezca
 * antes de que la petición llegue al servicio, que recibe el alcance ya
 * resuelto y no vuelve a confiar en los argumentos.
 */
@Resolver(() => Employee)
@UseGuards(GqlAuthGuard, TenantGuard)
export class EmployeesResolver {
  constructor(private readonly employeesService: EmployeesService) {}

  /** Lista paginada de empleados de una tienda. */
  @Query(() => EmployeesPaginated, { name: 'employees' })
  employees(
    @Tenant() scope: TenantScope,
    @Args() args: FetchEmployeesArgs,
  ): Promise<EmployeesPaginated> {
    return this.employeesService.findAll(scope, args);
  }

  /** Empleado por UUID público. */
  @Query(() => Employee, { name: 'employee' })
  employee(
    @Tenant() scope: TenantScope,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<Employee> {
    return this.employeesService.findOne(scope, uuid);
  }

  /** Departamentos de una tienda. */
  @Query(() => [Department], { name: 'departments' })
  departments(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<Department[]> {
    return this.employeesService.findAllDepartments(scope);
  }

  /** Puestos de una tienda. */
  @Query(() => [Position], { name: 'positions' })
  positions(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    _storeUuid?: string,
  ): Promise<Position[]> {
    return this.employeesService.findAllPositions(scope);
  }
}
