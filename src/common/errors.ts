import { unwrapResolverError } from '@apollo/server/errors';
import {
  Catch,
  ConflictException,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import { GraphQLFormattedError } from 'graphql';
import { QueryFailedError } from 'typeorm';

const logger = new Logger('GraphQL');

/** Clients see only the errors we throw on purpose. */
export const hideInternalErrors = (
  formatted: GraphQLFormattedError,
  error: unknown,
): GraphQLFormattedError => {
  const cause = unwrapResolverError(error);
  const code = formatted.extensions?.code;
  if (code !== 'INTERNAL_SERVER_ERROR' || cause instanceof HttpException) {
    return formatted;
  }
  logger.error(`${formatted.path?.join('.')}: ${formatted.message}`);
  return {
    message: 'Internal server error',
    path: formatted.path,
    locations: formatted.locations,
    extensions: { code },
  };
};

/** Keeps query values, such as password hashes, out of NestJS's error log. */
@Catch(QueryFailedError)
export class QueryValuesFilter implements ExceptionFilter {
  catch(error: QueryFailedError) {
    Object.assign(error, { parameters: undefined });
    // Returning nothing lets NestJS log the error and pass it on
  }
}

const CONFLICTS = [
  '23505', // unique
  '23P01', // exclusion: overlapping shows
];

/** Turns a "this already exists" database error into a message for people. */
export async function rejectConflict<T>(
  write: Promise<T>,
  message: string,
): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (
      error instanceof QueryFailedError &&
      CONFLICTS.includes((error.driverError as { code?: string }).code)
    ) {
      throw new ConflictException(message);
    }
    throw error;
  }
}
