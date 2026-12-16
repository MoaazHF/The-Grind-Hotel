import { registerEnumType } from '@nestjs/graphql';

export enum UserRole {
  USER = 'USER',
  STAFF = 'STAFF', // checks tickets at the door
  ADMIN = 'ADMIN',
}
registerEnumType(UserRole, { name: 'UserRole' });
