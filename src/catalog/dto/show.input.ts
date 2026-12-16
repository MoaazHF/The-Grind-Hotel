import { Field, Float, InputType, Int, PartialType } from '@nestjs/graphql';
import { IsDate, IsNumber, Max, Min } from 'class-validator';

@InputType()
export class CreateShowInput {
  @Field(() => Int)
  movieId: number;

  @Field(() => Int)
  hallId: number;

  @Field({ description: 'With a time zone, like 2027-01-31T20:00:00+02:00' })
  @IsDate()
  startsAt: Date;

  @Field(() => Int, { defaultValue: 20 })
  @Min(0)
  @Max(120)
  adsMin: number;

  @Field(() => Float)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100_000)
  standardPrice: number;

  @Field(() => Float, { defaultValue: 0 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100_000)
  vipExtra: number;
}

// Fields can be left out, but not set to null. Without omitDefaultValues,
// leaving out vipExtra would set it to 0.
@InputType()
export class UpdateShowInput extends PartialType(CreateShowInput, {
  skipNullProperties: false,
  omitDefaultValues: true,
}) {
  @Field(() => Int)
  id: number;
}
