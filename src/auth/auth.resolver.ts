import { UseGuards } from '@nestjs/common';
import { Args, Context, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { LoginInput } from './dto/login-input-dto';
import { CurrentUser, Public } from './auth.decorators';
import { AUTH_COOKIE, authCookieOptions, SESSION_SECONDS } from './auth.cookie';
import { User } from '../user/entities/user.entity';
import { GqlThrottlerGuard } from '../common/gql-throttler.guard';

@Resolver()
export class AuthResolver {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @UseGuards(GqlThrottlerGuard)
  @Mutation(() => User)
  async signIn(
    @Args('loginInput') loginInput: LoginInput,
    @Context('res') res: Response,
  ): Promise<User> {
    const { user, token } = await this.authService.signIn(
      loginInput.email,
      loginInput.password,
    );
    res.cookie(AUTH_COOKIE, token, {
      ...authCookieOptions(),
      maxAge: SESSION_SECONDS * 1000,
    });
    return user;
  }

  @Public()
  @Mutation(() => Boolean)
  signOut(@Context('res') res: Response): boolean {
    res.clearCookie(AUTH_COOKIE, authCookieOptions());
    return true;
  }

  @Query(() => User)
  profile(@CurrentUser() user: User): User {
    return user;
  }
}
