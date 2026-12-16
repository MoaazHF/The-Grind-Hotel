import { Field, InputType, Int } from '@nestjs/graphql';
import { IsNotEmpty, Max, MaxLength, Min } from 'class-validator';

@InputType()
export class CreateHallInput {
  @Field()
  @IsNotEmpty()
  @MaxLength(50)
  name: string;

  @Field(() => Int, { description: 'Rows are named A to Z' })
  @Min(1)
  @Max(26)
  rows: number;

  @Field(() => Int)
  @Min(1)
  @Max(40)
  seatsPerRow: number;

  @Field(() => [String], { defaultValue: [], description: 'Like ["D", "E"]' })
  vipRows: string[];

  @Field(() => [String], {
    defaultValue: [],
    description:
      'Like ["A1", "A2"]. In a VIP row, these stay wheelchair spaces',
  })
  wheelchairSeats: string[];

  @Field(() => Int, { defaultValue: 20 })
  @Min(0)
  @Max(240)
  cleaningMin: number;
}
