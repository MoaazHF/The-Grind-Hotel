import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { User } from '../user/entities/user.entity';
import { UserRole } from '../user/user.enum';
import { UserService } from '../user/user.service';
import { IS_PUBLIC, ROLES } from './auth.decorators';
import { readAuthCookie } from './auth.cookie';

const asGuest = (error: unknown): undefined => {
  if (!(error instanceof UnauthorizedException)) throw error;
};

/** Runs on every query and mutation. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly userService: UserService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC,
      targets,
    );
    const { req } = GqlExecutionContext.create(context).getContext<{
      req?: Request & { user?: User };
    }>();
    if (!req) {
      throw new UnauthorizedException(); // WebSocket subscriptions
    }
    if (isPublic) {
      // Guests are welcome, but an admin may see more
      req.user = await this.authenticate(req).catch(asGuest);
      return true;
    }
    const user = await this.authenticate(req);

    const roles = this.reflector.getAllAndOverride<UserRole[]>(ROLES, targets);
    if (roles && !roles.includes(user.role)) {
      throw new ForbiddenException();
    }

    req.user = user;
    return true;
  }

  // Loads the user each time, so disabling an account or changing its role
  // takes effect immediately instead of when the cookie expires.
  private async authenticate(req: Request): Promise<User> {
    const token = readAuthCookie(req.headers.cookie);
    if (!token) {
      throw new UnauthorizedException();
    }

    let session: { sub: number; iat: number };
    try {
      session = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }

    const user = await this.userService.findActiveById(session.sub);
    // iat is in whole seconds, so compare whole seconds
    const changedAt = Math.floor(
      (user?.passwordChangedAt?.getTime() ?? 0) / 1000,
    );
    if (!user || session.iat < changedAt) {
      throw new UnauthorizedException();
    }
    return user;
  }
}
