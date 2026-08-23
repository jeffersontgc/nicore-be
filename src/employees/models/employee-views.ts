import { Field, Float, Int, ObjectType } from '@nestjs/graphql';

/**
 * Una fila del directorio de personal.
 *
 * Trae lo que se mira de un vistazo cuando hay siete personas en la lista: quién
 * es, en qué está, dónde trabaja, si está fichada ahora mismo y si algo suyo
 * necesita atención.
 */
@ObjectType()
export class EmployeeRow {
  @Field(() => String) uuid: string;
  @Field(() => String) fullName: string;
  @Field(() => String, { nullable: true }) employeeCode: string | null;
  @Field(() => String) status: string;
  @Field(() => String, { nullable: true }) positionName: string | null;
  @Field(() => String, { nullable: true }) departmentName: string | null;
  @Field(() => String, { nullable: true }) branchNames: string | null;
  @Field(() => String, { nullable: true }) phone: string | null;
  @Field(() => String, { nullable: true }) email: string | null;
  @Field(() => Date, { nullable: true }) hireDate: Date | null;
  @Field(() => Date, { nullable: true }) terminationDate: Date | null;
  /** Cuánto lleva en el negocio, en meses. */
  @Field(() => Int, { nullable: true }) tenureMonths: number | null;

  /** true si tiene cuenta para entrar al sistema. */
  @Field(() => Boolean) hasAccess: boolean;

  @Field(() => String, { nullable: true }) contractType: string | null;
  @Field(() => Date, { nullable: true }) contractEndDate: Date | null;
  /** Días para que el contrato venza. Negativo: ya venció. */
  @Field(() => Int, { nullable: true }) contractDaysLeft: number | null;

  @Field(() => Float, { nullable: true }) baseSalary: number | null;
  @Field(() => String, { nullable: true }) commissionPlanName: string | null;

  /** true si tiene un turno abierto ahora mismo. */
  @Field(() => Boolean) isClockedIn: boolean;
  @Field(() => Date, { nullable: true }) clockedInSince: Date | null;

  /** true si hoy está de permiso aprobado. */
  @Field(() => Boolean) isOnLeaveToday: boolean;
  @Field(() => String, { nullable: true }) leaveTypeToday: string | null;

  /** Permisos pedidos y sin resolver. */
  @Field(() => Int) pendingLeaveCount: number;
  /** Documentos vencidos o que vencen en treinta días. */
  @Field(() => Int) expiringDocumentCount: number;

  /** Lo trabajado en el rango, en minutos, y lo extra. */
  @Field(() => Int) workedMinutes: number;
  @Field(() => Int) overtimeMinutes: number;
  @Field(() => Int) lateCount: number;
  @Field(() => Int) absentCount: number;
}

/** El directorio con sus totales. */
@ObjectType()
export class EmployeeDirectoryView {
  @Field(() => [EmployeeRow]) data: EmployeeRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  /** De todo el filtro, no de la página. */
  @Field(() => Int) activeCount: number;
  @Field(() => Int) onLeaveCount: number;
  @Field(() => Int) clockedInCount: number;
  @Field(() => Float) monthlyPayroll: number;
  @Field(() => Int) pendingLeaveCount: number;
  @Field(() => Int) expiringDocumentCount: number;
  @Field(() => Int) withoutContractCount: number;
}

/** Un contrato. */
@ObjectType()
export class ContractRow {
  @Field(() => String) uuid: string;
  @Field(() => String) contractType: string;
  @Field(() => Date) startDate: Date;
  @Field(() => Date, { nullable: true }) endDate: Date | null;
  @Field(() => Float, { nullable: true }) salary: number | null;
  @Field(() => String, { nullable: true }) currencyCode: string | null;
  @Field(() => Float, { nullable: true }) workingHours: number | null;
  @Field(() => String) status: string;
  @Field(() => Int, { nullable: true }) daysLeft: number | null;
  @Field(() => Boolean) isCurrent: boolean;
}

/** Una línea de compensación. */
@ObjectType()
export class CompensationRow {
  @Field(() => String) uuid: string;
  @Field(() => String) compensationType: string;
  @Field(() => Float) amount: number;
  @Field(() => String, { nullable: true }) currencyCode: string | null;
  @Field(() => Date) effectiveFrom: Date;
  @Field(() => Date, { nullable: true }) effectiveTo: Date | null;
  @Field(() => Boolean) isCurrent: boolean;
}

/** Un día del horario. */
@ObjectType()
export class ScheduleRow {
  @Field(() => Int) dayOfWeek: number;
  @Field(() => String, { nullable: true }) startTime: string | null;
  @Field(() => String, { nullable: true }) endTime: string | null;
  @Field(() => String, { nullable: true }) breakStartTime: string | null;
  @Field(() => String, { nullable: true }) breakEndTime: string | null;
  @Field(() => Boolean) isDayOff: boolean;
  /** Los minutos que ese día debería trabajar, ya sin el descanso. */
  @Field(() => Int) plannedMinutes: number;
}

/** Un turno fichado. */
@ObjectType()
export class AttendanceRow {
  @Field(() => String) uuid: string;
  @Field(() => String) employeeUuid: string;
  @Field(() => String) employeeName: string;
  @Field(() => Date) checkIn: Date;
  @Field(() => Date, { nullable: true }) checkOut: Date | null;
  @Field(() => Int) workedMinutes: number;
  @Field(() => Int) overtimeMinutes: number;
  /** Los minutos previstos para ese día, según su horario. */
  @Field(() => Int) plannedMinutes: number;
  @Field(() => String) status: string;
  @Field(() => String, { nullable: true }) branchName: string | null;
  @Field(() => String, { nullable: true }) notes: string | null;
  /** true si el turno sigue abierto. */
  @Field(() => Boolean) isOpen: boolean;
}

/** La pizarra de asistencia. */
@ObjectType()
export class AttendanceView {
  @Field(() => [AttendanceRow]) data: AttendanceRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;

  @Field(() => Int) workedMinutes: number;
  @Field(() => Int) overtimeMinutes: number;
  @Field(() => Int) lateCount: number;
  @Field(() => Int) openCount: number;
}

/** Una ausencia. */
@ObjectType()
export class LeaveRow {
  @Field(() => String) uuid: string;
  @Field(() => String) employeeUuid: string;
  @Field(() => String) employeeName: string;
  @Field(() => String) leaveTypeName: string;
  @Field(() => Boolean) isPaid: boolean;
  @Field(() => Date) startDate: Date;
  @Field(() => Date) endDate: Date;
  /** Días naturales que abarca, extremos incluidos. */
  @Field(() => Int) dayCount: number;
  @Field(() => String) status: string;
  @Field(() => String, { nullable: true }) reason: string | null;
  @Field(() => String, { nullable: true }) approvedByName: string | null;
  @Field(() => Date, { nullable: true }) approvedAt: Date | null;
  /** true si el permiso incluye hoy. */
  @Field(() => Boolean) isActiveToday: boolean;

  /**
   * Quién más está de permiso **autorizado** en esos mismos días.
   *
   * Es lo que decide un permiso y no lo que lo describe: cuatro días se
   * autorizan sin pensar hasta que la otra persona del mostrador también los
   * tiene, y la tienda se queda sola. Solo los autorizados: los que todavía
   * esperan respuesta no bloquean nada.
   */
  @Field(() => [String]) overlappingNames: string[];
  @Field(() => [String]) allowedActions: string[];
}

/** La pizarra de ausencias. */
@ObjectType()
export class LeavesView {
  @Field(() => [LeaveRow]) data: LeaveRow[];
  @Field(() => Int) total: number;
  @Field(() => Int, { nullable: true }) currentPage: number | null;
  @Field(() => Int, { nullable: true }) lastPage: number | null;
  @Field(() => Int) pendingCount: number;
  @Field(() => Int) paidDayCount: number;
  @Field(() => Int) unpaidDayCount: number;
}

/** Un documento de la carpeta. */
@ObjectType()
export class EmployeeDocumentRow {
  @Field(() => String) uuid: string;
  @Field(() => String) documentType: string;
  @Field(() => String) name: string;
  @Field(() => String) fileUrl: string;
  @Field(() => Date, { nullable: true }) expiresAt: Date | null;
  /** Días para que caduque. Negativo: ya caducó. */
  @Field(() => Int, { nullable: true }) daysToExpiry: number | null;
  @Field(() => Date) createdAt: Date;
}

/** Un cambio de estado. */
@ObjectType()
export class StatusHistoryRow {
  @Field(() => String, { nullable: true }) oldStatus: string | null;
  @Field(() => String) newStatus: string;
  @Field(() => String, { nullable: true }) reason: string | null;
  @Field(() => String, { nullable: true }) changedByName: string | null;
  @Field(() => Date) changedAt: Date;
}

/** El puesto que tuvo alguien y cuándo. */
@ObjectType()
export class PositionHistoryRow {
  @Field(() => String) positionName: string;
  @Field(() => String, { nullable: true }) departmentName: string | null;
  @Field(() => Date) startDate: Date;
  @Field(() => Date, { nullable: true }) endDate: Date | null;
  @Field(() => Boolean) isCurrent: boolean;
}

/**
 * La ficha completa de una persona.
 *
 * Todo en una consulta y no en ocho: la pantalla de una persona enseña las ocho
 * cosas a la vez, y ocho viajes al servidor para pintarla una vez es lo que hace
 * que una ficha tarde en abrirse.
 */
@ObjectType()
export class EmployeeProfile {
  @Field(() => EmployeeRow) summary: EmployeeRow;

  @Field(() => String, { nullable: true }) identityDocument: string | null;
  @Field(() => Date, { nullable: true }) birthDate: Date | null;
  @Field(() => String, { nullable: true }) address: string | null;
  @Field(() => String, { nullable: true }) emergencyContactName: string | null;
  @Field(() => String, { nullable: true }) emergencyContactPhone: string | null;

  @Field(() => [ContractRow]) contracts: ContractRow[];
  @Field(() => [CompensationRow]) compensation: CompensationRow[];
  @Field(() => [ScheduleRow]) schedule: ScheduleRow[];
  @Field(() => [EmployeeDocumentRow]) documents: EmployeeDocumentRow[];
  @Field(() => [StatusHistoryRow]) statusHistory: StatusHistoryRow[];
  @Field(() => [PositionHistoryRow]) positionHistory: PositionHistoryRow[];
  @Field(() => [LeaveRow]) recentLeaves: LeaveRow[];
  @Field(() => [AttendanceRow]) recentAttendance: AttendanceRow[];

  /** Lo que ha vendido en el rango, si vende. */
  @Field(() => Float) salesTotal: number;
  @Field(() => Int) salesCount: number;
  /** Lo que se le debe de comisiones ahora mismo. */
  @Field(() => Float) commissionOwed: number;

  /** Los minutos previstos por semana según su horario. */
  @Field(() => Int) weeklyPlannedMinutes: number;
}

/** Un departamento con su gente. */
@ObjectType()
export class DepartmentRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => Boolean) isActive: boolean;
  @Field(() => Int) positionCount: number;
  @Field(() => Int) employeeCount: number;
}

/** Un puesto con su gente. */
@ObjectType()
export class PositionRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => String, { nullable: true }) departmentName: string | null;
  @Field(() => String, { nullable: true }) departmentUuid: string | null;
  @Field(() => Boolean) isActive: boolean;
  @Field(() => Int) employeeCount: number;
  /** El sueldo base medio de quien tiene este puesto. */
  @Field(() => Float, { nullable: true }) averageSalary: number | null;
}

/** Un tipo de ausencia con su uso. */
@ObjectType()
export class LeaveTypeRow {
  @Field(() => String) uuid: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) description: string | null;
  @Field(() => Boolean) isPaid: boolean;
  @Field(() => Boolean) requiresApproval: boolean;
  @Field(() => Boolean) isActive: boolean;
  @Field(() => Int) usageCount: number;
  @Field(() => Int) dayCount: number;
}
