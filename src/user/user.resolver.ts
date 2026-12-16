import {
  Resolver,
  Query,
  Mutation,
  Args,
  Int,
  Parent,
  ResolveField,
} from '@nestjs/graphql';
import { ForbiddenException } from '@nestjs/common';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators';
import { UserRole } from './user.enum';
import { UserService } from './user.service';
import { User } from './entities/user.entity';
import { CreateUserInput } from './dto/create-user.input';
import { UpdateUserInput } from './dto/update-user.input';

@Resolver(() => User)
export class UserResolver {
  constructor(private readonly userService: UserService) {}

  @Public()
  @Mutation(() => User)
  signUp(@Args('signUpInput') createUserInput: CreateUserInput): Promise<User> {
    return this.userService.create(createUserInput);
  }

  @Roles(UserRole.ADMIN)
  @Query(() => [User], { name: 'users' })
  users(): Promise<User[]> {
    return this.userService.findAll();
  }

  @Roles(UserRole.ADMIN)
  @Query(() => User, { name: 'user' })
  user(@Args('id', { type: () => Int }) id: number): Promise<User> {
    return this.userService.findOneById(id);
  }

  @Roles(UserRole.ADMIN)
  @Query(() => User, { name: 'userByEmail' })
  userByEmail(@Args('email') email: string): Promise<User> {
    return this.userService.findOneByEmail(email);
  }

  @Mutation(() => User)
  updateUser(
    @Args('updateUserInput') updateUserInput: UpdateUserInput,
    @CurrentUser() currentUser: User,
  ): Promise<User> {
    if (
      updateUserInput.id !== currentUser.id &&
      currentUser.role !== UserRole.ADMIN
    ) {
      throw new ForbiddenException();
    }
    return this.userService.update(updateUserInput.id, updateUserInput);
  }

  @Roles(UserRole.ADMIN)
  @Mutation(() => Boolean)
  removeUser(@Args('id', { type: () => Int }) id: number): Promise<boolean> {
    return this.userService.remove(id);
  }

  @ResolveField('fullName', () => String)
  getFullName(@Parent() user: User): string {
    return `${user.firstName} ${user.lastName}`;
  }
}
