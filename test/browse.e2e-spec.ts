import { PostgresQueryRunner } from 'typeorm/driver/postgres/PostgresQueryRunner';
import { Movie } from '../src/catalog/movie.entity';
import { SeatState } from '../src/catalog/seat-state';
import { SeatStatus, ShowSeat } from '../src/catalog/show-seat.entity';
import { Show, ShowStatus } from '../src/catalog/show.entity';
import { UserRole } from '../src/user/user.enum';
import { body, startApp } from './helpers';

describe('Browsing (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;

  beforeAll(async () => (t = await startApp()));
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await t.clean();
    await t.addMovie('Heat');
    await t.addHall();
  });
  afterEach(() => jest.restoreAllMocks());

  const setShow = (id: number, changes: Partial<Show>) =>
    t.db.getRepository(Show).update(id, changes);
  const publish = (id: number) => setShow(id, { status: ShowStatus.SCHEDULED });
  const showsOfMovie = async (cookie = '') => {
    const res = await t.gql('{ movie(id: 1) { shows { id } } }', cookie);
    return body<Movie & { shows: Show[] }>(res).data.movie.shows.map(
      (s) => s.id,
    );
  };
  const seatMap = async () => {
    const res = await t.gql(
      '{ seatMap(showId: 1) { seatId rowLabel seatNumber type price status } }',
    );
    return body<SeatState[]>(res).data.seatMap;
  };

  it('lists the upcoming shows of a movie, soonest first', async () => {
    await t.addShow(48); // 1
    await t.addShow(24); // 2
    await t.addShow(72); // 3, becomes a past show
    await Promise.all([1, 2, 3].map(publish));
    await setShow(3, {
      startsAt: new Date(Date.now() - 2000),
      hallFreeAt: new Date(Date.now() - 1000),
    });

    expect(await showsOfMovie()).toEqual([2, 1]);
  });

  it('hides draft and cancelled shows from everyone but admins', async () => {
    await t.addShow(24); // 1, draft
    await t.addShow(48); // 2, cancelled
    await setShow(2, { status: ShowStatus.CANCELLED });
    const user = await t.loginAs('user@mail.com');
    const admin = await t.loginAs('admin@mail.com', UserRole.ADMIN);

    for (const cookie of ['', user]) {
      expect(await showsOfMovie(cookie)).toEqual([]);
      for (const id of [1, 2]) {
        for (const query of [
          `{ show(id: ${id}) { id } }`,
          `{ seatMap(showId: ${id}) { seatId } }`,
        ]) {
          const res = await t.gql(query, cookie);
          expect(body(res).errors?.[0].message).toBe(`Show ${id} not found`);
        }
      }
    }
    expect(await showsOfMovie(admin)).toEqual([1]);
    const res = await t.gql('{ show(id: 2) { status } }', admin);
    expect(body<Show>(res).data.show.status).toBe('CANCELLED');
  });

  it('hides the shows of a hidden movie', async () => {
    await t.addShow();
    await publish(1);
    await t.db.getRepository(Movie).update(1, { isActive: false });
    for (const query of [
      '{ show(id: 1) { id } }',
      '{ seatMap(showId: 1) { seatId } }',
    ]) {
      const res = await t.gql(query);
      expect(body(res).errors?.[0].message).toBe('Show 1 not found');
    }
  });

  it('shows the price of each seat, and only if it is available', async () => {
    await t.addShow();
    await publish(1);
    const seats = t.db.getRepository(ShowSeat);
    await seats.update({ seatId: 2 }, { status: SeatStatus.BLOCKED });

    const map = await seatMap();
    expect(map).toHaveLength(10);
    expect(map[0]).toEqual({
      seatId: 1,
      rowLabel: 'A',
      seatNumber: 1,
      type: 'STANDARD',
      price: 100.1,
      status: 'AVAILABLE',
    });
    expect(map[1].status).toBe('UNAVAILABLE');
    expect(map[4]).toMatchObject({ type: 'WHEELCHAIR', price: 100.1 });
    expect(map[5]).toMatchObject({ rowLabel: 'B', type: 'VIP', price: 150.3 });
  });

  it('lists 20 shows with movie and hall in at most 3 queries', async () => {
    await t.addMovie('Alien');
    await t.addHall('Hall 2');
    for (let i = 0; i < 20; i++) {
      const show = await t.addShow(24 + i * 4, 1 + (i % 2), 1 + (i % 2));
      await publish(show.id);
    }

    const queries = jest.spyOn(PostgresQueryRunner.prototype, 'query');
    const res = await t.gql(
      '{ movies { title shows { movie { title } hall { name } } } }',
    );
    const movies = body<(Movie & { shows: Show[] })[]>(res).data.movies;
    expect(movies.map((m) => [m.title, m.shows.length])).toEqual([
      ['Alien', 10],
      ['Heat', 10],
    ]);
    expect(movies[0].shows[0]).toEqual({
      movie: { title: 'Alien' },
      hall: { name: 'Hall 2' },
    });
    expect(queries.mock.calls.length).toBeLessThanOrEqual(3);
  });
});
