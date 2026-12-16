import {
  Field,
  Float,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Exclusion,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { moneyColumn } from '../common/money';
import { Hall } from './hall.entity';
import { Movie } from './movie.entity';

export enum ShowStatus {
  DRAFT = 'DRAFT', // only admins see it
  SCHEDULED = 'SCHEDULED',
  CANCELLED = 'CANCELLED',
}
registerEnumType(ShowStatus, { name: 'ShowStatus' });

@Entity('shows')
@Index('shows_movie_idx', ['movieId', 'startsAt'])
@Check('shows_ads_ck', 'ads_min >= 0')
@Check('shows_price_ck', 'standard_price > 0')
@Check('shows_vip_extra_ck', 'vip_extra >= 0')
@Check('shows_time_ck', 'hall_free_at > starts_at')
@Exclusion(
  'shows_no_overlap',
  `USING gist (hall_id WITH =, tstzrange(starts_at, hall_free_at) WITH &&) WHERE (status <> 'CANCELLED')`,
)
@ObjectType()
export class Show {
  @PrimaryGeneratedColumn()
  @Field(() => Int)
  id: number;

  @ManyToOne(() => Movie, { nullable: false })
  @Field(() => Movie)
  movie: Movie;

  @Column()
  movieId: number;

  @ManyToOne(() => Hall, { nullable: false })
  @Field(() => Hall)
  hall: Hall;

  @Column()
  hallId: number;

  @Column('timestamptz')
  @Field({ description: 'When the ads begin; printed on the ticket' })
  startsAt: Date;

  @Column('smallint', { default: 20 })
  @Field(() => Int)
  adsMin: number;

  @Column('timestamptz') // start + ads + movie + cleaning
  hallFreeAt: Date;

  @Column(moneyColumn)
  @Field(() => Float)
  standardPrice: number;

  @Column({ ...moneyColumn, default: 0 })
  @Field(() => Float, { description: 'Added to the price of a VIP seat' })
  vipExtra: number;

  @Column({
    type: 'enum',
    enum: ShowStatus,
    enumName: 'show_status',
    default: ShowStatus.DRAFT,
  })
  @Field(() => ShowStatus)
  status: ShowStatus;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
