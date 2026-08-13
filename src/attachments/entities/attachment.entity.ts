import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { Store } from '../../stores/entities/store.entity';
import { User } from '../../users/entities/user.entity';
import { AttachmentStatus, AttachmentVisibility } from '../../utils/enums';

/**
 * Archivo adjunto (tabla `attachments`). Representa un archivo almacenado en
 * un proveedor externo (S3, disco, etc.) y vinculado de forma polimórfica a
 * cualquier entidad del sistema mediante `entityType`/`entityId`.
 */
@Entity({ name: 'attachments' })
@ObjectType()
export class Attachment {
  /** Identificador numérico interno (nunca se expone en GraphQL). */
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  /** Identificador público del adjunto. */
  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  /** FK a la tienda dueña del adjunto. */
  @Column({ name: 'store_id', type: 'bigint', nullable: true })
  @HideField()
  storeId?: number;

  /** Tienda a la que pertenece el adjunto. */
  @ManyToOne(() => Store, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'store_id' })
  @Field(() => Store, { nullable: true })
  store?: Relation<Store>;

  /** FK al usuario que subió el archivo (columna `uploaded_by`). */
  @Column({ name: 'uploaded_by', type: 'bigint', nullable: true })
  @HideField()
  uploadedBy?: number;

  /** Usuario que subió el archivo. */
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'uploaded_by' })
  @Field(() => User, { nullable: true })
  uploader?: Relation<User>;

  /** Tipo de entidad a la que se asocia el adjunto (referencia polimórfica). */
  @Column({ name: 'entity_type', type: 'varchar', length: 100 })
  @Field(() => String)
  entityType: string;

  /** Identificador de la entidad asociada (referencia polimórfica). */
  @Column({ name: 'entity_id', type: 'varchar', length: 100 })
  @Field(() => String)
  entityId: string;

  /** Proveedor de almacenamiento (ej. S3, LOCAL). */
  @Column({ name: 'storage_provider', type: 'varchar', length: 50 })
  @Field(() => String)
  storageProvider: string;

  /** Clave/ruta del archivo dentro del proveedor de almacenamiento. */
  @Column({ name: 'storage_key', type: 'varchar', length: 1000 })
  @Field(() => String)
  storageKey: string;

  /** Nombre original del archivo subido. */
  @Column({ name: 'original_filename', type: 'varchar', length: 500 })
  @Field(() => String)
  originalFilename: string;

  /** Nombre con el que se almacenó el archivo. */
  @Column({
    name: 'stored_filename',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  storedFilename?: string;

  /** Tipo MIME del archivo. */
  @Column({ name: 'mime_type', type: 'varchar', length: 150, nullable: true })
  @Field(() => String, { nullable: true })
  mimeType?: string;

  /** Extensión del archivo. */
  @Column({
    name: 'file_extension',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  @Field(() => String, { nullable: true })
  fileExtension?: string;

  /** Tamaño del archivo en bytes (bigint; se expone como cadena). */
  @Column({ name: 'file_size', type: 'bigint', nullable: true })
  @Field(() => String, { nullable: true })
  fileSize?: string;

  /** Suma de verificación (checksum) del archivo. */
  @Column({ name: 'checksum', type: 'varchar', length: 128, nullable: true })
  @Field(() => String, { nullable: true })
  checksum?: string;

  /** Visibilidad del adjunto. */
  @Column({
    name: 'visibility',
    type: 'enum',
    enum: AttachmentVisibility,
    enumName: 'attachment_visibility',
    default: AttachmentVisibility.PRIVATE,
  })
  @Field(() => AttachmentVisibility)
  visibility: AttachmentVisibility;

  /** Estado del adjunto. */
  @Column({
    name: 'status',
    type: 'enum',
    enum: AttachmentStatus,
    enumName: 'attachment_status',
    default: AttachmentStatus.ACTIVE,
  })
  @Field(() => AttachmentStatus)
  status: AttachmentStatus;

  /** Título descriptivo del adjunto. */
  @Column({ name: 'title', type: 'varchar', length: 255, nullable: true })
  @Field(() => String, { nullable: true })
  title?: string;

  /** Descripción del adjunto. */
  @Column({ name: 'description', type: 'text', nullable: true })
  @Field(() => String, { nullable: true })
  description?: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  @HideField()
  deletedAt?: Date;
}
