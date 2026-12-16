import { INestApplication } from '@nestjs/common';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { User } from '../src/user/entities/user.entity';
import { UserRole } from '../src/user/user.enum';

export const PASSWORD = 'Str0ng!Passw0rd';

export const body = <T = Partial<User>>(res: request.Response) =>
  res.body as {
    data: Record<string, T>;
    errors?: { message: string; extensions: { code: string } }[];
  };

export const errorCode = (res: request.Response) =>
  body(res).errors?.[0].extensions.code;

/** Starts the real app on the test database, with helpers to call it. */
export async function startApp() {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app: INestApplication<App> = moduleRef.createNestApplication();
  await app.init();
  const db = app.get(DataSource);

  const gql = (query: string, cookie = '') =>
    request(app.getHttpServer())
      .post('/graphql')
      .set('Cookie', cookie)
      .send({ query });

  const signUp = (email: string, overrides = '') =>
    gql(`mutation { signUp(signUpInput: {
      firstName: "Sara", lastName: "Ali", email: "${email}",
      password: "${PASSWORD}", phoneNumber: "01012345678"
      ${overrides}
    }) { id email role } }`);

  const signIn = (email: string, password = PASSWORD) =>
    gql(`mutation { signIn(loginInput: {
      email: "${email}", password: "${password}"
    }) { id email } }`);

  /** Creates a user and returns the cookie a browser would send back. */
  const loginAs = async (email: string, role = UserRole.USER) => {
    await signUp(email);
    await db.getRepository(User).update({ email }, { role });
    const res = await signIn(email);
    return res.headers['set-cookie'][0].split(';')[0];
  };

  /** Empties the database and forgets earlier sign-in attempts. */
  const clean = async () => {
    // The only public method that clears all counters; they work on after it
    app.get<ThrottlerStorageService>(ThrottlerStorage).onApplicationShutdown();
    const tables = db.entityMetadatas.map((entity) => entity.tableName);
    await db.query(`TRUNCATE ${tables.join()} RESTART IDENTITY CASCADE`);
  };

  return { app, db, gql, signUp, signIn, loginAs, clean };
}
