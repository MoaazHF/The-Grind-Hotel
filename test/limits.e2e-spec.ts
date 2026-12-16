import { Logger } from '@nestjs/common';
import { body, errorCode, PASSWORD, startApp } from './helpers';

describe('Limits (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;

  beforeAll(async () => (t = await startApp()));
  afterAll(() => t.app.close());
  beforeEach(() => t.clean());
  afterEach(() => jest.restoreAllMocks());

  const TOO_MANY = 'Too many attempts. Try again in a minute.';

  describe('sign in', () => {
    beforeEach(() => t.signUp('sara@mail.com'));

    it('refuses the 6th attempt, even with the right password', async () => {
      for (let i = 0; i < 5; i++) {
        const res = await t.signIn('sara@mail.com', 'wrong');
        expect(errorCode(res)).toBe('UNAUTHENTICATED');
      }
      const res = await t.signIn('sara@mail.com');
      expect(body(res).errors?.[0].message).toBe(TOO_MANY);
    });

    it('counts every attempt inside one request', async () => {
      const attempts = (n: number) =>
        t.gql(
          `mutation { ${Array.from(
            { length: n },
            (_, i) =>
              `a${i}: signIn(loginInput: { email: "sara@mail.com", password: "${PASSWORD}" }) { id }`,
          ).join('\n')} }`,
        );

      expect(body(await attempts(5)).errors).toBeUndefined();
      await t.clean();
      await t.signUp('sara@mail.com');
      expect(body(await attempts(6)).errors).toMatchObject([
        { message: TOO_MANY, path: ['a5'] },
      ]);
    });
  });

  it('refuses the 6th sign-up from one IP', async () => {
    for (let i = 0; i < 5; i++) {
      expect(body(await t.signUp(`u${i}@mail.com`)).errors).toBeUndefined();
    }
    const res = await t.signUp('u5@mail.com');
    expect(body(res).errors?.[0].message).toBe(TOO_MANY);
  });

  it('limits guessing the current password, per user', async () => {
    const sara = await t.loginAs('sara@mail.com');
    const omar = await t.loginAs('omar@mail.com');
    const change = (cookie: string) =>
      t.gql(
        'mutation { updateProfile(input: { email: "new@mail.com", currentPassword: "wrong" }) { id } }',
        cookie,
      );
    for (let i = 0; i < 5; i++) {
      expect(errorCode(await change(sara))).toBe('BAD_REQUEST');
    }
    expect(body(await change(sara)).errors?.[0].message).toBe(TOO_MANY);
    expect(errorCode(await change(omar))).toBe('BAD_REQUEST');
  });

  it('refuses queries deeper than 6 levels', async () => {
    const messages = async (query: string) =>
      body(await t.gql(query)).errors?.map((e) => e.message);
    const tooDeep = 'Queries can be at most 6 levels deep';

    expect(await messages('{a{b{c{d{e{f}}}}}}')).not.toContain(tooDeep);
    expect(await messages('{a{b{c{d{e{f{g}}}}}}}')).toContain(tooDeep);
  });

  it('hides unexpected errors from clients, but logs them', async () => {
    const cookie = await t.loginAs('sara@mail.com');
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    // PostgreSQL cannot store a zero byte
    const res = await t.gql(
      `mutation { updateProfile(input: {
        firstName: "a\\u0000", password: "N3w!Passw0rd",
        currentPassword: "${PASSWORD}"
      }) { id } }`,
      cookie,
    );

    expect(body(res).errors).toEqual([
      {
        message: 'Internal server error',
        path: ['updateProfile'],
        locations: expect.anything() as unknown,
        extensions: { code: 'INTERNAL_SERVER_ERROR' },
      },
    ]);
    const logged = log.mock.calls.flat() as Error[];
    const error = logged.find((e) => e instanceof Error);
    expect(error?.message).toContain('invalid byte sequence');
    expect(error).toHaveProperty('query');
    expect(JSON.stringify(error)).not.toContain('$argon2');
  });

  it('keeps the message of expected errors, without a stack trace', async () => {
    await t.signUp('sara@mail.com');
    const res = await t.signUp('sara@mail.com');
    expect(body(res).errors?.[0].message).toBe(
      'This email is already registered',
    );
    expect(res.text).not.toContain('stacktrace');
  });
});
