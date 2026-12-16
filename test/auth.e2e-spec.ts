import { DataSource } from 'typeorm';
import { User } from '../src/user/entities/user.entity';
import { body, errorCode, PASSWORD, startApp } from './helpers';

describe('Auth (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  let db: DataSource;

  beforeAll(async () => {
    t = await startApp();
    db = t.db;
  });
  afterAll(() => t.app.close());
  beforeEach(() => t.clean());

  describe('sign up', () => {
    it('creates a normal user', async () => {
      const res = await t.signUp('sara@mail.com');
      expect(body(res).data.signUp).toEqual({
        id: 1,
        email: 'sara@mail.com',
        role: 'USER',
      });
    });

    it('does not let anyone choose the admin role', async () => {
      const res = await t.signUp('sara@mail.com', 'role: ADMIN');
      expect(body(res).errors?.[0].message).toContain('"role" is not defined');
      expect(await db.getRepository(User).count()).toBe(0);
    });

    it('rejects invalid input', async () => {
      const res = await t.gql(`mutation { signUp(signUpInput: {
        firstName: "a", lastName: "b", email: "not-an-email",
        password: "1", phoneNumber: "x"
      }) { id } }`);
      expect(errorCode(res)).toBe('BAD_REQUEST');
      expect(await db.getRepository(User).count()).toBe(0);
    });

    it('rejects an email that is already registered', async () => {
      await t.signUp('sara@mail.com');
      const res = await t.signUp('sara@mail.com');
      expect(body(res).errors?.[0].message).toBe(
        'This email is already registered',
      );
    });
  });

  describe('email upper and lower case', () => {
    it('is one account', async () => {
      const first = await t.signUp('Sara@Mail.com');
      expect(body(first).data.signUp.email).toBe('sara@mail.com');

      const second = await t.signUp('sara@mail.com');
      expect(body(second).errors?.[0].message).toBe(
        'This email is already registered',
      );
    });

    it('does not matter when signing in', async () => {
      await t.signUp('sara@mail.com');
      const res = await t.signIn('SARA@mail.com');
      expect(body(res).data.signIn.email).toBe('sara@mail.com');
    });

    it('is enforced by the database too', async () => {
      await t.signUp('sara@mail.com');
      await expect(
        db.query(`UPDATE users SET email = 'Sara@mail.com'`),
      ).rejects.toThrow('users_email_lower_ck');
    });
  });

  describe('session cookie', () => {
    it('is httpOnly, SameSite=Lax and lasts one day', async () => {
      await t.signUp('sara@mail.com');
      const res = await t.signIn('sara@mail.com');
      const cookie = res.headers['set-cookie'][0];
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Max-Age=86400');
    });

    it('is not set when the password is wrong', async () => {
      await t.signUp('sara@mail.com');
      const res = await t.signIn('sara@mail.com', 'wrong');
      expect(errorCode(res)).toBe('UNAUTHENTICATED');
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('identifies the user', async () => {
      const cookie = await t.loginAs('sara@mail.com');
      const res = await t.gql('{ profile { email } }', cookie);
      expect(body(res).data.profile.email).toBe('sara@mail.com');
    });

    it('is rejected when missing or forged', async () => {
      for (const cookie of ['', 'token=forged']) {
        const res = await t.gql('{ profile { email } }', cookie);
        expect(errorCode(res)).toBe('UNAUTHENTICATED');
      }
    });

    it('is cleared on sign out', async () => {
      const res = await t.gql('mutation { signOut }');
      expect(res.headers['set-cookie'][0]).toMatch(/^token=;.*Expires=.*1970/);
    });

    it('stops working after a password change', async () => {
      const cookie = await t.loginAs('sara@mail.com');
      await new Promise((resolve) => setTimeout(resolve, 1100)); // next second
      await t.gql(
        `mutation { updateProfile(input: { password: "N3w!Passw0rd", currentPassword: "${PASSWORD}" }) { id } }`,
        cookie,
      );
      expect(errorCode(await t.gql('{ profile { email } }', cookie))).toBe(
        'UNAUTHENTICATED',
      );

      const res = await t.signIn('sara@mail.com', 'N3w!Passw0rd');
      const fresh = res.headers['set-cookie'][0].split(';')[0];
      const profile = await t.gql('{ profile { email } }', fresh);
      expect(body(profile).data.profile.email).toBe('sara@mail.com');
    });

    it('stops working as soon as the account is disabled', async () => {
      const cookie = await t.loginAs('sara@mail.com');
      await db.getRepository(User).update({ id: 1 }, { isActive: false });
      const profile = await t.gql('{ profile { email } }', cookie);
      expect(errorCode(profile)).toBe('UNAUTHENTICATED');
      expect(errorCode(await t.signIn('sara@mail.com'))).toBe(
        'UNAUTHENTICATED',
      );
    });
  });

  describe('password', () => {
    it('is hashed and usable after a change', async () => {
      const cookie = await t.loginAs('sara@mail.com');
      await t.gql(
        `mutation { updateProfile(input: { password: "N3w!Passw0rd", currentPassword: "${PASSWORD}" }) { id } }`,
        cookie,
      );
      expect(errorCode(await t.signIn('sara@mail.com'))).toBe(
        'UNAUTHENTICATED',
      );
      const res = await t.signIn('sara@mail.com', 'N3w!Passw0rd');
      expect(body(res).data.signIn.email).toBe('sara@mail.com');
    });

    it('is hashed even if it looks like a hash', async () => {
      const password = '$argon2id$v=19$m=65536,t=3,p=4$Abcdefgh$Abcdefgh';
      const cookie = await t.loginAs('sara@mail.com');
      await t.gql(
        `mutation { updateProfile(input: { password: "${password}", currentPassword: "${PASSWORD}" }) { id } }`,
        cookie,
      );
      const res = await t.signIn('sara@mail.com', password);
      expect(body(res).data?.signIn.email).toBe('sara@mail.com');
    });
  });
});
