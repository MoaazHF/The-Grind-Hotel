import { Field, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// GraphQL names cannot start with a digit; the database stores '12', '16', '18'
export enum AgeRating {
  G = 'G',
  PG = 'PG',
  AGE_12 = '12',
  AGE_16 = '16',
  AGE_18 = '18',
}
registerEnumType(AgeRating, { name: 'AgeRating' });

@Entity('movies')
@Check('movies_duration_ck', 'duration_min > 0')
@ObjectType()
export class Movie {
  @PrimaryGeneratedColumn()
  @Field(() => Int)
  id: number;

  @Column({ length: 150 })
  @Field()
  title: string;

  @Column('text')
  @Field()
  description: string;

  @Column({ length: 50 })
  @Field()
  genre: string;

  @Column('smallint')
  @Field(() => Int)
  durationMin: number;

  @Column({ type: 'enum', enum: AgeRating, enumName: 'age_rating' })
  @Field(() => AgeRating)
  ageRating: AgeRating;

  @Column('text', { nullable: true })
  @Field(() => String, { nullable: true })
  posterUrl: string | null;

  @Column({ default: true }) // hidden, never deleted: shows point to it
  @Field()
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
