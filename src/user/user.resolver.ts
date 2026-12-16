import { UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  Resolver,
  Query,
  Mutation,
  Args,
  Int,
  Parent,
  ResolveField,
} from '@nestjs/graphql';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators';
import { UserRole } from './user.enum';
import { UserService } from './user.service';
import { User } from './entities/user.entity';
import { CreateUserInput } from './dto/create-user.input';
import { UpdateProfileInput } from './dto/update-profile.input';
import { GqlThrottlerGuard } from '../common/gql-throttler.guard';

@Resolver(() => User)
export class UserResolver {
  constructor(private readonly userService: UserService) {}

  @Public()
  @UseGuards(GqlThrottlerGuard)
  @Mutation(() => User)
  signUp(@Args('signUpInput') createUserInput: CreateUserInput): Promise<User> {
    return this.userService.create(createUserInput);
  }

  @Roles(UserRole.ADMIN)
  @Query(() => [User], { name: 'users' })
  users(
    @Args('page', { type: () => Int, defaultValue: 1 }) page: number,
  ): Promise<User[]> {
    return this.userService.findAll(page);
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

  // Counted per user: a stolen cookie can be used from many IPs
  @Throttle({
    default: {
      getTracker: (req: { user: User }) => `user-${req.user.id}`,
    },
  })
  @UseGuards(GqlThrottlerGuard)
  @Mutation(() => User)
  updateProfile(
    @Args('input') input: UpdateProfileInput,
    @CurrentUser() currentUser: User,
  ): Promise<User> {
    return this.userService.updateProfile(currentUser, input);
  }

  @Roles(UserRole.ADMIN)
  @Mutation(() => User)
  setUserRole(
    @Args('userId', { type: () => Int }) userId: number,
    @Args('role', { type: () => UserRole }) role: UserRole,
    @CurrentUser() admin: User,
  ): Promise<User> {
    return this.userService.updateAsAdmin(admin, userId, { role });
  }

  @Roles(UserRole.ADMIN)
  @Mutation(() => User)
  setUserActive(
    @Args('userId', { type: () => Int }) userId: number,
    @Args('isActive') isActive: boolean,
    @CurrentUser() admin: User,
  ): Promise<User> {
    return this.userService.updateAsAdmin(admin, userId, { isActive });
  }

  @ResolveField('fullName', () => String)
  getFullName(@Parent() user: User): string {
    return `${user.firstName} ${user.lastName}`;
  }
}
