import { Field, HideField, Int, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Catálogo canónico de módulos del sistema (tabla `modules`).
 *
 * Es la lista contra la que se enciende y apaga todo: sin una fila aquí, un
 * módulo no puede pertenecer al techo de un plan, ni a la plantilla de un tipo
 * de negocio, ni ajustarse tienda a tienda.
 *
 * `isCore` marca los que nunca se apagan (usuarios, tiendas, configuración,
 * auditoría): sin ellos la tienda no podría ni administrarse a sí misma.
 */
@Entity({ name: 'modules' })
@ObjectType()
export class Module {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del módulo. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** Código único del módulo (ej. `sales`, `inventory`). */
  @Column({ name: 'code', type: 'varchar', length: 100, unique: true })
  @Field(() => String)
  code: string;

  /** Nombre para la interfaz de administración. */
  @Column({ name: 'name', type: 'varchar', length: 150 })
  @Field(() => String)
  name: string;

  /** Descripción larga del módulo. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  /** Módulo esencial: está siempre habilitado, lo diga quien lo diga. */
  @Column({ name: 'is_core', type: 'boolean', default: false })
  @Field(() => Boolean)
  isCore: boolean;

  /** Orden en el menú. */
  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  @Field(() => Int)
  sortOrder: number;

  /** Indica si el módulo sigue disponible en la plataforma. */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  @Field(() => Boolean)
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
