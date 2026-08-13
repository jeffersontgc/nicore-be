import { ObjectType, Field, HideField, Int } from '@nestjs/graphql';
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Catálogo de monedas (ISO 4217). Es global, no por tienda: el código de una
 * moneda es universal y no tiene sentido duplicarlo por negocio.
 *
 * `decimalDigits` existe porque no todas las monedas usan dos decimales (el
 * yen no usa ninguno) y los importes deben redondearse según la moneda.
 */
@Entity({ name: 'currencies' })
@ObjectType()
export class Currency {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ type: 'varchar', length: 3, unique: true })
  @Field(() => String)
  code: string;

  @Column({ type: 'varchar', length: 100 })
  @Field(() => String)
  name: string;

  @Column({ type: 'varchar', length: 10, nullable: true })
  @Field(() => String, { nullable: true })
  symbol?: string;

  @Column({ name: 'decimal_digits', type: 'smallint', default: 2 })
  @Field(() => Int)
  decimalDigits: number;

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
