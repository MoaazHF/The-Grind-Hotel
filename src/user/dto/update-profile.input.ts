import { CreateUserInput } from './create-user.input';
import { Field, InputType, PartialType } from '@nestjs/graphql';
import { IsOptional, IsString } from 'class-validator';

// Fields can be left out, but not set to null
@InputType()
export class UpdateProfileInput extends PartialType(CreateUserInput, {
  skipNullProperties: false,
}) {
  @Field({
    nullable: true,
    description: 'Needed to change your email or password',
  })
  @IsOptional()
  @IsString()
  currentPassword?: string;
}
