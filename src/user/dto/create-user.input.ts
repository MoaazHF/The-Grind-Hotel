import { Field, InputType } from '@nestjs/graphql';
import { LowerCase } from '../lower-case.decorator';
import {
  IsEmail,
  IsNotEmpty,
  IsPhoneNumber,
  IsString,
  IsStrongPassword,
} from 'class-validator';

@InputType()
export class CreateUserInput {
  @Field()
  @IsString()
  @IsNotEmpty({ message: 'The First Name is required.' })
  firstName: string;

  @Field()
  @IsString()
  @IsNotEmpty({ message: 'The Last Name is required.' })
  lastName: string;

  @Field()
  @LowerCase()
  @IsEmail()
  @IsNotEmpty({ message: 'The Email is Required.' })
  email: string;

  @Field()
  @IsStrongPassword()
  @IsNotEmpty({ message: 'The Password is Required.' })
  password: string;

  @Field({ nullable: false })
  @IsPhoneNumber('EG')
  phoneNumber: string;
}
