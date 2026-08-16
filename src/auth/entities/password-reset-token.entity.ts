import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  type Relation,
} from 'typeorm';

import { User } from '../../users/entities/user.entity';

/**
 * Token de restablecimiento de contraseña.
 *
 * **No es un `@ObjectType()` y no se expone en GraphQL a propósito.** No hay
 * ninguna consulta legítima que devuelva estas filas: quien pide el
 * restablecimiento recibe el token por correo y nada más. Publicarlo aunque
 * fuera tras un guard convertiría cualquier fallo de autorización en un robo de
 * cuentas.
 *
 * `tokenHash` es el SHA-256 hexadecimal del token que viajó en el correo; el
 * token en claro no se guarda en ningún sitio. Ver la migración
 * `1756000000000-PasswordResetTokens` para por qué SHA-256 y no bcrypt.
 */
@Entity({ name: 'password_reset_tokens' })
export class PasswordResetToken {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Column({ type: 'uuid', unique: true })
  uuid: string;

  @Column({ name: 'user_id', type: 'bigint' })
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: Relation<User>;

  @Column({ name: 'token_hash', type: 'char', length: 64 })
  tokenHash: string;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  /** Sellado al usarlo. Es lo que lo hace de un solo uso. */
  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt?: Date | null;

  @Column({ name: 'ip_address', type: 'varchar', length: 64, nullable: true })
  ipAddress?: string;

  @Column({ name: 'user_agent', type: 'text', nullable: true })
  userAgent?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
