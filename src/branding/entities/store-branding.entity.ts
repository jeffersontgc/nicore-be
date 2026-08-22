import { Field, HideField, ObjectType } from '@nestjs/graphql';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';

import { Store } from '../../stores/entities/store.entity';

/**
 * Los colores y la tipografía con los que se pinta la tienda.
 *
 * Una fila por tienda, creada con los valores de la marca Nicore: una tienda
 * que nunca entre a personalizar se ve exactamente igual que hoy.
 *
 * **No guarda el color del texto sobre cada fondo.** Se calcula a partir de la
 * luminancia del color elegido; dejarlo configurar sería dejar construir una
 * tienda ilegible. Ver docs/store-branding.md.
 */
@Entity({ name: 'store_branding' })
@ObjectType()
export class StoreBranding {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  @HideField()
  id: number;

  @Column({ type: 'uuid', unique: true })
  @Field(() => String)
  uuid: string;

  @Column({ name: 'store_id', type: 'bigint', unique: true })
  @HideField()
  storeId: number;

  @OneToOne(() => Store, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'store_id' })
  @HideField()
  store?: Relation<Store>;

  /**
   * El color de la marca. Es el que toma `bg-primary` en la aplicación.
   *
   * Formato `#rrggbb`, en minúscula. Lo normaliza el servicio para que dos
   * tiendas con el mismo color no queden con `#FFF` y `#ffffff`.
   */
  @Column({ name: 'primary_color', type: 'varchar', length: 7 })
  @Field(() => String)
  primaryColor: string;

  /** El color de los botones de acción. Suele ser el mismo, no siempre. */
  @Column({ name: 'button_color', type: 'varchar', length: 7 })
  @Field(() => String)
  buttonColor: string;

  /**
   * La tipografía, por su identificador corto: `geist`, `inter`…
   *
   * Texto y no enum de Postgres: añadir una fuente es entonces un despliegue
   * del frontend y no una migración con `ALTER TYPE`. La lista de las válidas
   * la impone la API, y el frontend cae a la de siempre ante una desconocida.
   */
  @Column({ name: 'font_family', type: 'varchar', length: 40 })
  @Field(() => String)
  fontFamily: string;

  /**
   * El fondo de pantalla: `white`, `gray`, `dark`, `black` o `system`.
   *
   * A diferencia de los dos colores, es una **lista cerrada**. Un fondo libre
   * arrastra todo lo demás: los textos, los bordes y las superficies de las
   * tarjetas se calculan contra él, y un fondo a media luz deja la aplicación
   * sin contraste en ningún sitio. Ver docs/store-branding.md.
   */
  @Column({ type: 'varchar', length: 16, default: 'white' })
  @Field(() => String)
  background: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Field(() => Date)
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  @Field(() => Date)
  updatedAt: Date;
}
