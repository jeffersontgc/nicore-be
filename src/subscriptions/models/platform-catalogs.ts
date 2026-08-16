import { Field, Int, ObjectType } from '@nestjs/graphql';

/**
 * Un módulo del sistema, visto desde el console.
 *
 * Lleva `storeCount` porque la pregunta que se hace el superadministrador al
 * mirar el catálogo es "¿esto lo usa alguien?": un módulo que nadie tiene
 * encendido es candidato a revisar, y el dato no está en la tabla.
 */
@ObjectType()
export class PlatformModuleRow {
  @Field(() => String) uuid: string;
  @Field(() => String) code: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) description?: string | null;
  /** Los que nunca se apagan: usuarios, tiendas, configuración, auditoría. */
  @Field(() => Boolean) isCore: boolean;
  @Field(() => Boolean) isActive: boolean;
  @Field(() => Int) sortOrder: number;
  /** Tiendas que lo tienen encendido hoy. */
  @Field(() => Int) storeCount: number;
  /** Giros que lo traen en su plantilla. */
  @Field(() => Int) businessTypeCount: number;
}

/** Un módulo dentro de la plantilla de un giro. */
@ObjectType()
export class BusinessTypeModuleRow {
  @Field(() => String) moduleUuid: string;
  @Field(() => String) code: string;
  @Field(() => String) name: string;
  @Field(() => Boolean) isCore: boolean;
  /** `true` si este giro lo trae precargado. */
  @Field(() => Boolean) included: boolean;
}

/**
 * Un tipo de negocio con su plantilla.
 *
 * La plantilla es lo que se precarga al dar de alta una tienda; no restringe
 * nada después. Ver `docs/plans-and-billing.md`, sección 5.
 */
@ObjectType()
export class PlatformBusinessTypeRow {
  @Field(() => String) uuid: string;
  @Field(() => String) code: string;
  @Field(() => String) name: string;
  @Field(() => String, { nullable: true }) description?: string | null;
  @Field(() => Boolean) isActive: boolean;
  /** Tiendas dadas de alta con este giro. */
  @Field(() => Int) storeCount: number;
  @Field(() => Int) moduleCount: number;
  /** Todos los módulos, marcando cuáles trae la plantilla. */
  @Field(() => [BusinessTypeModuleRow]) modules: BusinessTypeModuleRow[];
}
