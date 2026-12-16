import { Movie } from '../src/catalog/movie.entity';
import { UserRole } from '../src/user/user.enum';
import { body, errorCode, startApp } from './helpers';

describe('Movies (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  let admin: string;

  beforeAll(async () => (t = await startApp()));
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await t.clean();
    admin = await t.loginAs('admin@mail.com', UserRole.ADMIN);
  });

  const FIELDS = 'id title durationMin ageRating posterUrl isActive';
  const valid = {
    title: '"Heat"',
    description: '"Cops and robbers"',
    genre: '"Crime"',
    durationMin: '170',
    ageRating: 'AGE_16',
  };
  const create = (changes: object = {}, cookie = admin) =>
    t.gql(
      `mutation { createMovie(input: { ${Object.entries({
        ...valid,
        ...changes,
      })
        .map(([name, value]) => `${name}: ${value}`)
        .join()} }) { ${FIELDS} } }`,
      cookie,
    );
  const update = (fields: string, cookie = admin) =>
    t.gql(
      `mutation { updateMovie(input: { ${fields} }) { ${FIELDS} } }`,
      cookie,
    );
  const titles = async (cookie = '') =>
    body<Movie[]>(await t.gql('{ movies { title } }', cookie)).data.movies.map(
      (m) => m.title,
    );

  it('are created by an admin and open to guests', async () => {
    const movie = {
      id: 1,
      title: 'Heat',
      durationMin: 170,
      ageRating: 'AGE_16',
      posterUrl: null,
      isActive: true,
    };
    expect(body(await create()).data.createMovie).toEqual(movie);
    const res = await t.gql(`{ movie(id: 1) { ${FIELDS} } }`);
    expect(body(res).data.movie).toEqual(movie);
    expect(await titles()).toEqual(['Heat']);
  });

  it.each([
    ['title', '""'],
    ['title', `"${'a'.repeat(151)}"`],
    ['genre', '""'],
    ['durationMin', '0'],
    ['durationMin', '601'],
    ['posterUrl', '"javascript:alert(1)"'],
  ])('refuse %s: %s', async (field, value) => {
    expect(errorCode(await create({ [field]: value }))).toBe('BAD_REQUEST');
  });

  it('can be changed by admins only', async () => {
    await create();
    const user = await t.loginAs('user@mail.com');
    const staff = await t.loginAs('staff@mail.com', UserRole.STAFF);
    for (const send of [
      (cookie: string) => create({}, cookie),
      (cookie: string) => update('id: 1, title: "New"', cookie),
    ]) {
      expect(errorCode(await send(''))).toBe('UNAUTHENTICATED');
      expect(errorCode(await send(user))).toBe('FORBIDDEN');
      expect(errorCode(await send(staff))).toBe('FORBIDDEN');
    }
    expect(await titles(admin)).toEqual(['Heat']);
  });

  it('keep the fields that an update leaves out', async () => {
    await create({ posterUrl: '"https://example.com/heat.jpg"' });
    const changed = body<Movie>(await update('id: 1, title: "Heat 2"'));
    expect(changed.data.updateMovie).toMatchObject({
      title: 'Heat 2',
      durationMin: 170,
      posterUrl: 'https://example.com/heat.jpg',
    });

    const cleared = body<Movie>(await update('id: 1, posterUrl: null'));
    expect(cleared.data.updateMovie.posterUrl).toBeNull();
    for (const field of ['title', 'isActive']) {
      const res = await update(`id: 1, ${field}: null`);
      expect(errorCode(res)).toBe('BAD_REQUEST');
    }
    expect(body(await update('id: 9, title: "x"')).errors?.[0].message).toBe(
      'Movie 9 not found',
    );
  });

  it('are invisible to everyone but admins when hidden', async () => {
    await create();
    await create({ title: '"Alien"' });
    await update('id: 1, isActive: false');

    const user = await t.loginAs('user@mail.com');
    for (const cookie of ['', user, 'token=broken']) {
      expect(await titles(cookie)).toEqual(['Alien']);
      const res = await t.gql('{ movie(id: 1) { title } }', cookie);
      expect(body(res).errors?.[0].message).toBe('Movie 1 not found');
    }
    expect(await titles(admin)).toEqual(['Alien', 'Heat']);
    const res = await t.gql('{ movie(id: 1) { title } }', admin);
    expect(body<Movie>(res).data.movie.title).toBe('Heat');
  });
});
