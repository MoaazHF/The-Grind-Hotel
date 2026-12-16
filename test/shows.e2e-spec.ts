import { Show, ShowStatus } from '../src/catalog/show.entity';
import { ShowSeat } from '../src/catalog/show-seat.entity';
import { UserRole } from '../src/user/user.enum';
import { body, errorCode, startApp } from './helpers';

describe('Shows (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  let admin: string;

  beforeAll(async () => (t = await startApp()));
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await t.clean();
    admin = await t.loginAs('admin@mail.com', UserRole.ADMIN);
    await t.addMovie(); // 100 minutes, so a show uses the hall for 140
    await t.addHall(); // 10 seats
  });

  const FIELDS = 'id startsAt adsMin standardPrice vipExtra status';
  const START = new Date(Date.now() + 48 * 3_600_000);
  const after = (minutes: number) =>
    new Date(START.getTime() + minutes * 60_000).toISOString();

  const create = (startsAt: string, fields = '', cookie = admin) =>
    t.gql(
      `mutation { createShow(input: {
        movieId: 1, hallId: 1, startsAt: "${startsAt}", standardPrice: 150.55
        ${fields}
      }) { ${FIELDS} } }`,
      cookie,
    );
  const update = (fields: string, cookie = admin) =>
    t.gql(
      `mutation { updateShow(input: { id: 1, ${fields} }) { ${FIELDS} } }`,
      cookie,
    );
  const publish = (cookie = admin) =>
    t.gql(`mutation { publishShow(id: 1) { ${FIELDS} } }`, cookie);
  const message = (res: Awaited<ReturnType<typeof create>>) =>
    body(res).errors?.[0].message;

  const getShow = () => t.db.getRepository(Show).findOneByOrFail({ id: 1 });
  const setShow = (changes: Partial<Show>) =>
    t.db.getRepository(Show).update(1, changes);
  const countSeats = () => t.db.getRepository(ShowSeat).count();

  const BUSY = 'The hall is busy at that time';

  describe('creating', () => {
    it('makes a draft with a row for each seat', async () => {
      expect(body(await create(after(0))).data.createShow).toEqual({
        id: 1,
        startsAt: after(0),
        adsMin: 20,
        standardPrice: 150.55,
        vipExtra: 0,
        status: 'DRAFT',
      });
      expect(await countSeats()).toBe(10);
      expect((await getShow()).hallFreeAt.toISOString()).toBe(after(140));
    });

    it('allows back-to-back shows but no overlap', async () => {
      await create(after(0));
      expect(message(await create(after(139)))).toBe(BUSY);
      expect(message(await create(after(-139)))).toBe(BUSY);
      expect(message(await create(after(140)))).toBeUndefined();
      expect(await countSeats()).toBe(20);

      await t.addHall('Hall 2');
      const other = await t.gql(
        `mutation { createShow(input: {
          movieId: 1, hallId: 2, startsAt: "${after(0)}", standardPrice: 1
        }) { id } }`,
        admin,
      );
      expect(message(other)).toBeUndefined();
    });

    it('lets only one of many simultaneous overlapping shows through', async () => {
      const results = await Promise.all(
        Array.from({ length: 12 }, (_, i) => create(after(i * 5))),
      );
      const errors = results.map(message);
      expect(errors.filter((e) => e === undefined)).toHaveLength(1);
      expect(errors.filter((e) => e === BUSY)).toHaveLength(11);
      expect(await countSeats()).toBe(10);
    });

    it('can reuse the time of a cancelled show', async () => {
      await create(after(0));
      await setShow({ status: ShowStatus.CANCELLED });
      expect(message(await create(after(0)))).toBeUndefined();
    });

    it('refuses bad input', async () => {
      expect(message(await create('2020-01-01T20:00:00Z'))).toBe(
        'A show must start in the future',
      );
      expect(message(await create(after(0), 'adsMin: -1'))).toBeDefined();
      expect(message(await create(after(0), 'vipExtra: 0.001'))).toBeDefined();
      expect(message(await create('nonsense'))).toBeDefined();
      const noHall = await t.gql(
        `mutation { createShow(input: {
          movieId: 1, hallId: 9, startsAt: "${after(0)}", standardPrice: 1
        }) { id } }`,
        admin,
      );
      expect(message(noHall)).toBe('Hall 9 not found');
      expect(await countSeats()).toBe(0);
    });
  });

  describe('editing', () => {
    it('keeps the fields that are left out', async () => {
      await create(after(0), 'vipExtra: 40, adsMin: 10');
      const res = await update('standardPrice: 99.9');
      expect(body<Show>(res).data.updateShow).toMatchObject({
        standardPrice: 99.9,
        vipExtra: 40,
        adsMin: 10,
        startsAt: after(0),
      });
      expect((await getShow()).vipExtra).toBe(40);
    });

    it('moves the hall time, and still refuses overlaps', async () => {
      await create(after(0));
      await create(after(140));
      expect(message(await update(`startsAt: "${after(60)}"`))).toBe(BUSY);

      await update(`startsAt: "${after(-60)}", adsMin: 30`);
      const show = await getShow();
      expect(show.startsAt.toISOString()).toBe(after(-60));
      expect(show.hallFreeAt.toISOString()).toBe(after(90));
    });

    it('replaces the seats when the hall changes', async () => {
      await create(after(0));
      await t.addHall('Hall 2'); // seats 11 to 20
      await update('hallId: 2');
      const seats = await t.db
        .getRepository(ShowSeat)
        .find({ order: { seatId: 'ASC' } });
      expect(seats.map((s) => s.seatId)).toEqual(
        Array.from({ length: 10 }, (_, i) => 11 + i),
      );
    });

    it('changes only the prices once there are bookings', async () => {
      await create(after(0));
      await t.db.query(`
        INSERT INTO bookings (user_id, show_id, seat_count, standard_price,
          vip_extra, total_price, expires_at)
        VALUES (1, 1, 1, 1, 1, 1, now())
      `);
      expect(message(await update('adsMin: 5'))).toBe(
        'This show has bookings, so only its prices can change',
      );
      expect(message(await update('standardPrice: 5'))).toBeUndefined();
    });

    it('cannot change the length of a movie with upcoming shows', async () => {
      await create(after(0));
      const setLength = () =>
        t.gql(
          'mutation { updateMovie(input: { id: 1, durationMin: 200 }) { id } }',
          admin,
        );
      expect(message(await setLength())).toBe(
        'The length of a movie with upcoming shows cannot change',
      );
      await setShow({ status: ShowStatus.CANCELLED });
      expect(message(await setLength())).toBeUndefined();
    });
  });

  describe('publishing', () => {
    it('makes a draft bookable', async () => {
      await create(after(0));
      expect(body<Show>(await publish()).data.publishShow.status).toBe(
        'SCHEDULED',
      );
      expect((await getShow()).status).toBe('SCHEDULED');
    });

    it('is refused for past, cancelled and unknown shows', async () => {
      expect(message(await publish())).toBe('Show 1 not found');
      await create(after(0));
      await setShow({ startsAt: new Date(Date.now() - 1000) });
      expect(message(await publish())).toBe('This show has already started');
      expect(message(await update('standardPrice: 1'))).toBe(
        'This show has already started',
      );
      await setShow({ status: ShowStatus.CANCELLED });
      expect(message(await publish())).toBe('This show is cancelled');
    });
  });

  it('are managed by admins only', async () => {
    const staff = await t.loginAs('staff@mail.com', UserRole.STAFF);
    for (const send of [
      (cookie: string) => create(after(0), '', cookie),
      (cookie: string) => update('adsMin: 1', cookie),
      publish,
    ]) {
      expect(errorCode(await send(''))).toBe('UNAUTHENTICATED');
      expect(errorCode(await send(staff))).toBe('FORBIDDEN');
    }
  });
});
