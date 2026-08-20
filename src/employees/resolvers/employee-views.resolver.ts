import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';

import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { GqlAuthGuard } from '../../auth/guards/gql-auth.guard';
import { StoreOwnerGuard } from '../../auth/guards/store-owner.guard';
import type { ValidatedUser } from '../../auth/strategies/jwt.strategy';
import { Tenant } from '../../common/tenant/tenant.decorator';
import { TenantGuard } from '../../common/tenant/tenant.guard';
import { TenantScope } from '../../common/tenant/tenant-scope';
import { SuccessResponse } from '../../utils/models/success';
import {
  AttendanceAdjustInput,
  AttendanceInput,
  CompensationInput,
  ContractInput,
  EmployeeDocumentInput,
  EmployeeInput,
  EmployeeStatusInput,
  LeaveInput,
  LeaveTypeInput,
  OrgUnitInput,
  ScheduleInput,
} from '../dto/employee.input';
import {
  FetchAttendanceArgs,
  FetchEmployeeDirectoryArgs,
  FetchLeavesArgs,
} from '../dto/fetch-employee-views.args';
import {
  AttendanceView,
  DepartmentRow,
  EmployeeDirectoryView,
  EmployeeProfile,
  LeavesView,
  LeaveTypeRow,
  PositionRow,
} from '../models/employee-views';
import { EmployeeViewsService } from '../services/employee-views.service';
import { EmployeesWriteService } from '../services/employees-write.service';

/**
 * Las pantallas de personal.
 *
 * **Todo lleva `StoreOwnerGuard`.** Una ficha de personal tiene el sueldo, el
 * documento de identidad, la dirección y el teléfono de emergencia de cada
 * compañero; el mostrador no necesita nada de eso para trabajar. Es el mismo
 * criterio que en contabilidad y comisiones.
 *
 * El único hueco previsible es fichar: si algún día el vendedor marca su propia
 * entrada desde el punto de venta, eso será una mutación aparte y con su propio
 * alcance —"solo puedo fichar por mí"—, no un permiso general sobre el módulo.
 */
@Resolver()
@UseGuards(GqlAuthGuard, TenantGuard, StoreOwnerGuard)
export class EmployeeViewsResolver {
  constructor(
    private readonly views: EmployeeViewsService,
    private readonly write: EmployeesWriteService,
  ) {}

  // ─── Lectura ────────────────────────────────────────────────────────────────

  /** El directorio con sus catorce filtros. */
  @Query(() => EmployeeDirectoryView, { name: 'employeeDirectory' })
  directory(
    @Tenant() scope: TenantScope,
    @Args() args: FetchEmployeeDirectoryArgs,
  ): Promise<EmployeeDirectoryView> {
    return this.views.directory(scope, args);
  }

  /** La ficha completa de una persona, en una sola consulta. */
  @Query(() => EmployeeProfile, { name: 'employeeProfile' })
  profile(
    @Tenant() scope: TenantScope,
    @Args('employeeUuid', { type: () => String }) employeeUuid: string,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
    @Args('from', { type: () => String, nullable: true }) from?: string,
    @Args('to', { type: () => String, nullable: true }) to?: string,
  ): Promise<EmployeeProfile> {
    return this.views.profile(scope, storeUuid, employeeUuid, from, to);
  }

  /** La pizarra de asistencia. */
  @Query(() => AttendanceView, { name: 'attendanceView' })
  attendance(
    @Tenant() scope: TenantScope,
    @Args() args: FetchAttendanceArgs,
  ): Promise<AttendanceView> {
    return this.views.attendance(scope, args);
  }

  /** La pizarra de ausencias. */
  @Query(() => LeavesView, { name: 'leavesView' })
  leaves(
    @Tenant() scope: TenantScope,
    @Args() args: FetchLeavesArgs,
  ): Promise<LeavesView> {
    return this.views.leaves(scope, args);
  }

  @Query(() => [DepartmentRow], { name: 'departmentsView' })
  departments(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
  ): Promise<DepartmentRow[]> {
    return this.views.departments(scope, storeUuid);
  }

  @Query(() => [PositionRow], { name: 'positionsView' })
  positions(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
  ): Promise<PositionRow[]> {
    return this.views.positions(scope, storeUuid);
  }

  @Query(() => [LeaveTypeRow], { name: 'leaveTypesView' })
  leaveTypes(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String, nullable: true })
    storeUuid?: string,
  ): Promise<LeaveTypeRow[]> {
    return this.views.leaveTypes(scope, storeUuid);
  }

  // ─── La ficha ───────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  saveEmployee(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('input') input: EmployeeInput,
  ): Promise<SuccessResponse> {
    return this.write.saveEmployee(scope, input, user.id);
  }

  /** Cambia el estado. Al terminar, además le quita el acceso al sistema. */
  @Mutation(() => SuccessResponse)
  setEmployeeStatus(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('input') input: EmployeeStatusInput,
  ): Promise<SuccessResponse> {
    return this.write.setStatus(scope, input, user.id);
  }

  // ─── Contrato y sueldo ──────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  saveEmployeeContract(
    @Tenant() scope: TenantScope,
    @Args('input') input: ContractInput,
  ): Promise<SuccessResponse> {
    return this.write.saveContract(scope, input);
  }

  @Mutation(() => SuccessResponse)
  saveEmployeeCompensation(
    @Tenant() scope: TenantScope,
    @Args('input') input: CompensationInput,
  ): Promise<SuccessResponse> {
    return this.write.saveCompensation(scope, input);
  }

  @Mutation(() => SuccessResponse)
  saveEmployeeSchedule(
    @Tenant() scope: TenantScope,
    @Args('input') input: ScheduleInput,
  ): Promise<SuccessResponse> {
    return this.write.saveSchedule(scope, input);
  }

  // ─── Asistencia ─────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  employeeCheckIn(
    @Tenant() scope: TenantScope,
    @Args('input') input: AttendanceInput,
  ): Promise<SuccessResponse> {
    return this.write.checkIn(scope, input);
  }

  @Mutation(() => SuccessResponse)
  employeeCheckOut(
    @Tenant() scope: TenantScope,
    @Args('input') input: AttendanceInput,
  ): Promise<SuccessResponse> {
    return this.write.checkOut(scope, input);
  }

  @Mutation(() => SuccessResponse)
  adjustAttendance(
    @Tenant() scope: TenantScope,
    @Args('input') input: AttendanceAdjustInput,
  ): Promise<SuccessResponse> {
    return this.write.adjustAttendance(scope, input);
  }

  // ─── Ausencias ──────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  requestEmployeeLeave(
    @Tenant() scope: TenantScope,
    @Args('input') input: LeaveInput,
  ): Promise<SuccessResponse> {
    return this.write.requestLeave(scope, input);
  }

  @Mutation(() => SuccessResponse)
  resolveEmployeeLeave(
    @CurrentUser() user: ValidatedUser,
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('approve', { type: () => Boolean }) approve: boolean,
    @Args('reason', { type: () => String, nullable: true }) reason?: string,
  ): Promise<SuccessResponse> {
    return this.write.resolveLeave(scope, uuid, approve, reason, user.id);
  }

  @Mutation(() => SuccessResponse)
  cancelEmployeeLeave(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
    @Args('reason', { type: () => String }) reason: string,
  ): Promise<SuccessResponse> {
    return this.write.cancelLeave(scope, uuid, reason);
  }

  @Mutation(() => SuccessResponse)
  saveLeaveType(
    @Tenant() scope: TenantScope,
    @Args('input') input: LeaveTypeInput,
  ): Promise<SuccessResponse> {
    return this.write.saveLeaveType(scope, input);
  }

  // ─── Documentos ─────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  saveEmployeeDocument(
    @Tenant() scope: TenantScope,
    @Args('input') input: EmployeeDocumentInput,
  ): Promise<SuccessResponse> {
    return this.write.saveDocument(scope, input);
  }

  @Mutation(() => SuccessResponse)
  deleteEmployeeDocument(
    @Tenant() scope: TenantScope,
    @Args('storeUuid', { type: () => String }) _storeUuid: string,
    @Args('uuid', { type: () => String }) uuid: string,
  ): Promise<SuccessResponse> {
    return this.write.deleteDocument(scope, uuid);
  }

  // ─── Organigrama ────────────────────────────────────────────────────────────

  @Mutation(() => SuccessResponse)
  saveDepartment(
    @Tenant() scope: TenantScope,
    @Args('input') input: OrgUnitInput,
  ): Promise<SuccessResponse> {
    return this.write.saveDepartment(scope, input);
  }

  @Mutation(() => SuccessResponse)
  savePosition(
    @Tenant() scope: TenantScope,
    @Args('input') input: OrgUnitInput,
  ): Promise<SuccessResponse> {
    return this.write.savePosition(scope, input);
  }
}
