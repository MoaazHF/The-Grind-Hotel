import { Field, InputType } from '@nestjs/graphql';
import { IsEmail } from 'class-validator';
import { LowerCase } from '../../user/lower-case.decorator';

@InputType()
export class LoginInput {
  @Field()
  @LowerCase()
  @IsEmail()
  email: string;

  @Field()
  password: string;
}
