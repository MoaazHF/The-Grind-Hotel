import { CreateUserInput } from './create-user.input';
import { InputType, PartialType } from '@nestjs/graphql';

// Fields can be left out, but not set to null
@InputType()
export class UpdateProfileInput extends PartialType(CreateUserInput, {
  skipNullProperties: false,
}) {}
