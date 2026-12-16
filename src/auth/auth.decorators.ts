import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { User } from '../user/entities/user.entity';
import { UserRole } from '../user/user.enum';

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';

/** Allows access without logging in. Everything else requires a login. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);

/** On a `@Public()` operation this is undefined for guests. */
export const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext): User =>
    GqlExecutionContext.create(context).getContext<{ req: { user: User } }>()
      .req.user,
);
