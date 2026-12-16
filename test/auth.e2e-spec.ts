import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { User } from '../src/user/entities/user.entity';
import { UserRole } from '../src/user/user.enum';

const PASSWORD = 'Str0ng!Passw0rd';

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let db: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    db = app.get(DataSource);
  });

  afterAll(() => app.close());

  beforeEach(() => db.query('TRUNCATE users RESTART IDENTITY CASCADE'));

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

  const body = (res: request.Response) =>
    res.body as {
      data: Record<string, Partial<User>>;
      errors?: { message: string; extensions: { code: string } }[];
    };

  const errorCode = (res: request.Response) =>
    body(res).errors?.[0].extensions.code;

  describe('sign up', () => {
    it('creates a normal user', async () => {
      const res = await signUp('sara@mail.com');
      expect(body(res).data.signUp).toEqual({
        id: 1,
        email: 'sara@mail.com',
        role: 'USER',
      });
    });

    it('does not let anyone choose the admin role', async () => {
      const res = await signUp('sara@mail.com', 'role: ADMIN');
      expect(body(res).errors?.[0].message).toContain('"role" is not defined');
      expect(await db.getRepository(User).count()).toBe(0);
    });

    it('rejects invalid input', async () => {
      const res = await gql(`mutation { signUp(signUpInput: {
        firstName: "a", lastName: "b", email: "not-an-email",
        password: "1", phoneNumber: "x"
      }) { id } }`);
      expect(errorCode(res)).toBe('BAD_REQUEST');
      expect(await db.getRepository(User).count()).toBe(0);
    });

    it('rejects an email that is already registered', async () => {
      await signUp('sara@mail.com');
      const res = await signUp('sara@mail.com');
      expect(body(res).errors?.[0].message).toBe(
        'This email is already registered',
      );
    });
  });

  describe('email upper and lower case', () => {
    it('is one account', async () => {
      const first = await signUp('Sara@Mail.com');
      expect(body(first).data.signUp.email).toBe('sara@mail.com');

      const second = await signUp('sara@mail.com');
      expect(body(second).errors?.[0].message).toBe(
        'This email is already registered',
      );
    });

    it('does not matter when signing in', async () => {
      await signUp('sara@mail.com');
      const res = await signIn('SARA@mail.com');
      expect(body(res).data.signIn.email).toBe('sara@mail.com');
    });

    it('is enforced by the database too', async () => {
      await signUp('sara@mail.com');
      await expect(
        db.query(`UPDATE users SET email = 'Sara@mail.com'`),
      ).rejects.toThrow('users_email_lower_ck');
    });
  });

  describe('session cookie', () => {
    it('is httpOnly, SameSite=Lax and lasts one day', async () => {
      await signUp('sara@mail.com');
      const res = await signIn('sara@mail.com');
      const cookie = res.headers['set-cookie'][0];
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Max-Age=86400');
    });

    it('is not set when the password is wrong', async () => {
      await signUp('sara@mail.com');
      const res = await signIn('sara@mail.com', 'wrong');
      expect(errorCode(res)).toBe('UNAUTHENTICATED');
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('identifies the user', async () => {
      const cookie = await loginAs('sara@mail.com');
      const res = await gql('{ profile { email } }', cookie);
      expect(body(res).data.profile.email).toBe('sara@mail.com');
    });

    it('is rejected when missing or forged', async () => {
      for (const cookie of ['', 'token=forged']) {
        const res = await gql('{ profile { email } }', cookie);
        expect(errorCode(res)).toBe('UNAUTHENTICATED');
      }
    });

    it('is cleared on sign out', async () => {
      const res = await gql('mutation { signOut }');
      expect(res.headers['set-cookie'][0]).toMatch(/^token=;.*Expires=.*1970/);
    });

    it('stops working after a password change', async () => {
      const cookie = await loginAs('sara@mail.com');
      await new Promise((resolve) => setTimeout(resolve, 1100)); // next second
      await gql(
        'mutation { updateUser(updateUserInput: { id: 1, password: "N3w!Passw0rd" }) { id } }',
        cookie,
      );
      expect(errorCode(await gql('{ profile { email } }', cookie))).toBe(
        'UNAUTHENTICATED',
      );

      const res = await signIn('sara@mail.com', 'N3w!Passw0rd');
      const fresh = res.headers['set-cookie'][0].split(';')[0];
      const profile = await gql('{ profile { email } }', fresh);
      expect(body(profile).data.profile.email).toBe('sara@mail.com');
    });

    it('stops working as soon as the account is disabled', async () => {
      const cookie = await loginAs('sara@mail.com');
      await db.getRepository(User).update({ id: 1 }, { isActive: false });
      const profile = await gql('{ profile { email } }', cookie);
      expect(errorCode(profile)).toBe('UNAUTHENTICATED');
      expect(errorCode(await signIn('sara@mail.com'))).toBe('UNAUTHENTICATED');
    });
  });

  describe('permissions', () => {
    const adminOnly = [
      '{ users { id } }',
      '{ user(id: 1) { id } }',
      '{ userByEmail(email: "sara@mail.com") { id } }',
      'mutation { removeUser(id: 1) }',
    ];

    it.each(adminOnly)('%s needs an admin', async (query) => {
      expect(errorCode(await gql(query))).toBe('UNAUTHENTICATED');

      const user = await loginAs('sara@mail.com');
      expect(errorCode(await gql(query, user))).toBe('FORBIDDEN');

      const admin = await loginAs('admin@mail.com', UserRole.ADMIN);
      expect(body(await gql(query, admin)).errors).toBeUndefined();
    });

    it('lets users edit only themselves', async () => {
      await signUp('other@mail.com'); // id 1
      const cookie = await loginAs('sara@mail.com'); // id 2
      const rename = (id: number) =>
        gql(
          `mutation { updateUser(updateUserInput: { id: ${id}, firstName: "New" }) { firstName } }`,
          cookie,
        );

      expect(errorCode(await rename(1))).toBe('FORBIDDEN');
      expect(body(await rename(2)).data.updateUser.firstName).toBe('New');
    });

    it('keeps passwords hashed and usable after a change', async () => {
      const cookie = await loginAs('sara@mail.com');
      await gql(
        'mutation { updateUser(updateUserInput: { id: 1, password: "N3w!Passw0rd" }) { id } }',
        cookie,
      );
      expect(errorCode(await signIn('sara@mail.com'))).toBe('UNAUTHENTICATED');
      const res = await signIn('sara@mail.com', 'N3w!Passw0rd');
      expect(body(res).data.signIn.email).toBe('sara@mail.com');
    });
  });
});
