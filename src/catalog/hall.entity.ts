import { Field, Int, ObjectType } from '@nestjs/graphql';
import { Check, Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('halls')
@Unique('halls_name_uq', ['name'])
@Check('halls_cleaning_ck', 'cleaning_min >= 0')
@ObjectType()
export class Hall {
  @PrimaryGeneratedColumn()
  @Field(() => Int)
  id: number;

  @Column({ length: 50 })
  @Field()
  name: string;

  @Column('smallint', { default: 20 })
  @Field(() => Int)
  cleaningMin: number;
}
