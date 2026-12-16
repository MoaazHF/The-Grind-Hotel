import { Field, InputType, Int, PartialType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { AgeRating } from '../movie.entity';

@InputType()
export class CreateMovieInput {
  @Field()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @Field()
  @IsNotEmpty()
  @MaxLength(5000)
  description: string;

  @Field()
  @IsNotEmpty()
  @MaxLength(50)
  genre: string;

  @Field(() => Int)
  @Min(1)
  @Max(600)
  durationMin: number;

  @Field(() => AgeRating)
  @IsEnum(AgeRating)
  ageRating: AgeRating;

  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2000)
  posterUrl?: string | null;
}

// Fields can be left out, but only posterUrl can be set to null
@InputType()
export class UpdateMovieInput extends PartialType(CreateMovieInput, {
  skipNullProperties: false,
}) {
  @Field(() => Int)
  id: number;

  @Field({ nullable: true, description: 'false hides the movie from guests' })
  @ValidateIf((input: UpdateMovieInput) => input.isActive !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
