import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Employee } from './employee.entity';

/**
 * Vínculo 1:1 entre un empleado y su cuenta de usuario (tabla `employee_users`).
 * La PK es `employee_id` y `user_id` es único.
 */
@Entity({ name: 'employee_users' })
@ObjectType()
export class EmployeeUser {
  @PrimaryColumn({ name: 'employee_id', type: 'bigint' })
  @HideField()
  employeeId: number;

  /** Empleado vinculado. */
  @OneToOne(() => Employee, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'employee_id' })
  @Field(() => Employee)
  employee: Relation<Employee>;

  @Column({ name: 'user_id', type: 'bigint', unique: true })
  @HideField()
  userId: number;

  /** Cuenta de usuario del empleado. */
  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  @Field(() => User)
  user: Relation<User>;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;
}
