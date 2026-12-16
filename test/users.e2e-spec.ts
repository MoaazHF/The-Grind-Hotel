import { User } from '../src/user/entities/user.entity';
import { UserRole } from '../src/user/user.enum';
import { body, errorCode, PASSWORD, startApp } from './helpers';

describe('Users (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;

  beforeAll(async () => (t = await startApp()));
  afterAll(() => t.app.close());
  beforeEach(() => t.clean());

  const setRole = (userId: number, role: string, cookie: string) =>
    t.gql(
      `mutation { setUserRole(userId: ${userId}, role: ${role}) { role } }`,
      cookie,
    );
  const setActive = (userId: number, isActive: boolean, cookie: string) =>
    t.gql(
      `mutation { setUserActive(userId: ${userId}, isActive: ${isActive}) { isActive } }`,
      cookie,
    );
  const updateProfile = (fields: string, cookie: string) =>
    t.gql(
      `mutation { updateProfile(input: { ${fields} }) { id firstName email } }`,
      cookie,
    );

  describe('who can do what', () => {
    const adminOnly = [
      '{ users { id } }',
      '{ user(id: 1) { id } }',
      '{ userByEmail(email: "user@mail.com") { id } }',
      'mutation { setUserRole(userId: 1, role: USER) { id } }',
      'mutation { setUserActive(userId: 1, isActive: true) { id } }',
    ];

    it.each(adminOnly)('%s needs an admin', async (query) => {
      expect(errorCode(await t.gql(query))).toBe('UNAUTHENTICATED');

      const user = await t.loginAs('user@mail.com');
      expect(errorCode(await t.gql(query, user))).toBe('FORBIDDEN');

      const staff = await t.loginAs('staff@mail.com', UserRole.STAFF);
      expect(errorCode(await t.gql(query, staff))).toBe('FORBIDDEN');

      const admin = await t.loginAs('admin@mail.com', UserRole.ADMIN);
      expect(body(await t.gql(query, admin)).errors).toBeUndefined();
    });

    it('everyone except guests can update their own profile', async () => {
      expect(errorCode(await updateProfile('firstName: "New"', ''))).toBe(
        'UNAUTHENTICATED',
      );
      for (const role of Object.values(UserRole)) {
        const cookie = await t.loginAs(`${role.toLowerCase()}@mail.com`, role);
        const res = await updateProfile('firstName: "New"', cookie);
        expect(body(res).data.updateProfile.firstName).toBe('New');
      }
    });
  });

  describe('roles', () => {
    it('take effect on the next request', async () => {
      const user = await t.loginAs('user@mail.com'); // id 1
      const admin = await t.loginAs('admin@mail.com', UserRole.ADMIN);

      const res = await setRole(1, 'STAFF', admin);
      expect(body(res).data.setUserRole.role).toBe('STAFF');

      const profile = await t.gql('{ profile { role } }', user);
      expect(body(profile).data.profile.role).toBe('STAFF');
    });

    it('cannot be changed on your own account', async () => {
      const admin = await t.loginAs('admin@mail.com', UserRole.ADMIN);
      expect(errorCode(await setRole(1, 'USER', admin))).toBe('FORBIDDEN');
      expect(body(await t.gql('{ users { id } }', admin)).errors).toBe(
        undefined,
      );
    });

    it('give a clear error for an unknown user', async () => {
      const admin = await t.loginAs('admin@mail.com', UserRole.ADMIN);
      const res = await setRole(99, 'STAFF', admin);
      expect(body(res).errors?.[0].message).toBe('User 99 not found');
    });
  });

  describe('disabling an account', () => {
    it('blocks it at once, and can be undone', async () => {
      const user = await t.loginAs('user@mail.com'); // id 1
      const admin = await t.loginAs('admin@mail.com', UserRole.ADMIN);

      await setActive(1, false, admin);
      expect(errorCode(await t.gql('{ profile { id } }', user))).toBe(
        'UNAUTHENTICATED',
      );
      expect(errorCode(await t.signIn('user@mail.com'))).toBe(
        'UNAUTHENTICATED',
      );

      await setActive(1, true, admin);
      expect(body(await t.signIn('user@mail.com')).data.signIn.id).toBe(1);
    });

    it('is not possible on your own account', async () => {
      const admin = await t.loginAs('admin@mail.com', UserRole.ADMIN);
      expect(errorCode(await setActive(1, false, admin))).toBe('FORBIDDEN');
    });
  });

  describe('profile', () => {
    it('changes only your own account', async () => {
      await t.signUp('other@mail.com'); // id 1
      const cookie = await t.loginAs('user@mail.com'); // id 2
      const res = await updateProfile('firstName: "New"', cookie);
      expect(body(res).data.updateProfile).toEqual({
        id: 2,
        firstName: 'New',
        email: 'user@mail.com',
      });
      const other = await t.db.getRepository(User).findOneByOrFail({ id: 1 });
      expect(other.firstName).toBe('Sara');
    });

    it('cannot change the role or pick another user', async () => {
      const cookie = await t.loginAs('user@mail.com');
      for (const field of ['role: ADMIN', 'id: 1', 'isActive: true']) {
        const res = await updateProfile(field, cookie);
        expect(body(res).errors?.[0].message).toContain('is not defined');
      }
    });

    it('needs the current password to change the email or password', async () => {
      const cookie = await t.loginAs('user@mail.com');
      for (const fields of [
        'email: "new@mail.com"',
        'password: "N3w!Passw0rd"',
        'email: "new@mail.com", currentPassword: "wrong"',
        'email: "new@mail.com", currentPassword: null',
      ]) {
        const res = await updateProfile(fields, cookie);
        expect(body(res).errors?.[0].message).toBe(
          'Your current password is missing or wrong',
        );
      }
      const res = await updateProfile(
        `email: "new@mail.com", currentPassword: "${PASSWORD}"`,
        cookie,
      );
      expect(body(res).data.updateProfile.email).toBe('new@mail.com');
    });

    it('does not need it when the email stays the same', async () => {
      const cookie = await t.loginAs('user@mail.com');
      const res = await updateProfile(
        'firstName: "New", email: "User@mail.com"',
        cookie,
      );
      expect(body(res).data.updateProfile.firstName).toBe('New');
    });

    it('refuses values that are too long', async () => {
      const cookie = await t.loginAs('user@mail.com');
      const long = `firstName: "${'a'.repeat(51)}"`;
      expect(errorCode(await updateProfile(long, cookie))).toBe('BAD_REQUEST');
    });

    it('accepts an empty change', async () => {
      const cookie = await t.loginAs('user@mail.com');
      const res = await updateProfile('', cookie);
      expect(body(res).data?.updateProfile.firstName).toBe('Sara');
    });

    it('rejects null and an email that is taken', async () => {
      await t.signUp('other@mail.com');
      const cookie = await t.loginAs('user@mail.com');
      expect(errorCode(await updateProfile('firstName: null', cookie))).toBe(
        'BAD_REQUEST',
      );
      const res = await updateProfile(
        `email: "Other@mail.com", currentPassword: "${PASSWORD}"`,
        cookie,
      );
      expect(body(res).errors?.[0].message).toBe(
        'This email is already registered',
      );
    });
  });

  it('lists at most 50 users per page', async () => {
    const admin = await t.loginAs('admin@mail.com', UserRole.ADMIN); // id 1
    await t.db.query(`
      INSERT INTO users (first_name, last_name, email, password, phone_number)
      SELECT 'a', 'b', 'u' || n || '@mail.com', 'x', '1'
      FROM generate_series(2, 60) n
    `);
    const ids = async (args: string) => {
      const res = await t.gql(`{ users${args} { id } }`, admin);
      return (body(res).data.users as Partial<User>[]).map((u) => u.id);
    };

    const first = await ids('');
    expect(first).toHaveLength(50);
    expect(first[0]).toBe(1);
    expect(await ids('(page: 2)')).toEqual(
      Array.from({ length: 10 }, (_, i) => 51 + i),
    );
    expect(await ids('(page: -5)')).toEqual(first);
  });
});
