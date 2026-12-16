import { INestApplication } from '@nestjs/common';
import { ThrottlerStorage, ThrottlerStorageService } from '@nestjs/throttler';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { AgeRating } from '../src/catalog/movie.entity';
import { HallsService } from '../src/catalog/halls.service';
import { MoviesService } from '../src/catalog/movies.service';
import { ShowsService } from '../src/catalog/shows.service';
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
  // Listening all the time lets tests send requests in parallel
  await app.listen(0);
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

  const addMovie = (title = 'Heat', durationMin = 100) =>
    app.get(MoviesService).create({
      title,
      description: 'A movie',
      genre: 'Crime',
      durationMin,
      ageRating: AgeRating.PG,
    });

  /** 2 rows of 5: A is standard, B is VIP, and A5 is a wheelchair space. */
  const addHall = (name = 'Hall 1') =>
    app.get(HallsService).create({
      name,
      rows: 2,
      seatsPerRow: 5,
      vipRows: ['B'],
      wheelchairSeats: ['A5'],
      cleaningMin: 20,
    });

  /** A draft in movie 1 and hall 1. */
  const addShow = (hoursFromNow = 24, movieId = 1, hallId = 1) =>
    app.get(ShowsService).create(
      {
        movieId,
        hallId,
        startsAt: new Date(Date.now() + hoursFromNow * 3_600_000),
        adsMin: 20,
        standardPrice: 100.1,
        vipExtra: 50.2,
      },
      { role: UserRole.ADMIN } as User,
    );

  return {
    app,
    db,
    gql,
    signUp,
    signIn,
    loginAs,
    clean,
    addMovie,
    addHall,
    addShow,
  };
}
