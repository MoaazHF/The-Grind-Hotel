import { registerEnumType } from '@nestjs/graphql';

export enum UserRole {
  USER = 'USER',
  STAFF = 'STAFF', // checks tickets at the door
  ADMIN = 'ADMIN',
}
registerEnumType(UserRole, { name: 'UserRole' });

/** Guests have no user. */
export const isAdmin = (user?: { role: UserRole }) =>
  user?.role === UserRole.ADMIN;
