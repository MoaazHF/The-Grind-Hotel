import { ExecutionContext, Injectable } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Request, Response } from 'express';

/** Runs per field, so many attempts in one request all count. */
@Injectable()
export class GqlThrottlerGuard extends ThrottlerGuard {
  protected errorMessage = 'Too many attempts. Try again in a minute.';

  protected getRequestResponse(context: ExecutionContext) {
    return GqlExecutionContext.create(context).getContext<{
      req: Request;
      res: Response;
    }>();
  }
}
