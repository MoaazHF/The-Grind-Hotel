import { Hall } from '../src/catalog/hall.entity';
import { Seat, SeatType } from '../src/catalog/seat.entity';
import { UserRole } from '../src/user/user.enum';
import { body, errorCode, startApp } from './helpers';

describe('Halls (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  let admin: string;

  beforeAll(async () => (t = await startApp()));
  afterAll(() => t.app.close());
  beforeEach(async () => {
    await t.clean();
    admin = await t.loginAs('admin@mail.com', UserRole.ADMIN);
  });

  const create = (fields: string, cookie = admin) =>
    t.gql(
      `mutation { createHall(input: { ${fields} }) { id name cleaningMin } }`,
      cookie,
    );
  const small = 'name: "Hall 1", rows: 5, seatsPerRow: 10';
  const countSeats = (type?: SeatType) =>
    t.db.getRepository(Seat).countBy({ type });

  it('get a seat for each place', async () => {
    const res = await create(
      `${small}, vipRows: ["E"], wheelchairSeats: ["A1", "A10"]`,
    );
    expect(body(res).data.createHall).toEqual({
      id: 1,
      name: 'Hall 1',
      cleaningMin: 20,
    });
    expect(await countSeats()).toBe(50);
    expect(await countSeats(SeatType.VIP)).toBe(10);

    const wheelchair = await t.db.getRepository(Seat).find({
      where: { type: SeatType.WHEELCHAIR },
      order: { seatNumber: 'ASC' },
    });
    expect(wheelchair.map((s) => `${s.rowLabel}${s.seatNumber}`)).toEqual([
      'A1',
      'A10',
    ]);
  });

  it('can have 26 rows of 40, and no more', async () => {
    expect(
      body(await create('name: "Big", rows: 26, seatsPerRow: 40')).errors,
    ).toBeUndefined();
    expect(await countSeats()).toBe(1040);

    for (const size of [
      'rows: 27, seatsPerRow: 1',
      'rows: 1, seatsPerRow: 41',
      'rows: 0, seatsPerRow: 1',
    ]) {
      const res = await create(`name: "Other", ${size}`);
      expect(errorCode(res)).toBe('BAD_REQUEST');
    }
  });

  it('refuse rows and seats that do not exist', async () => {
    const res = await create(
      `${small}, vipRows: ["E", "F"], wheelchairSeats: ["A11"]`,
    );
    expect(body(res).errors?.[0].message).toBe('Not in this hall: F, A11');
  });

  it('are created with all their seats or not at all', async () => {
    await t.db.query('ALTER TABLE seats ADD CONSTRAINT tmp CHECK (id < 30)');
    try {
      expect(body(await create(small)).errors).toHaveLength(1);
    } finally {
      await t.db.query('ALTER TABLE seats DROP CONSTRAINT tmp');
    }
    expect(await t.db.getRepository(Hall).count()).toBe(0);
    expect(await countSeats()).toBe(0);
  });

  it('need different names', async () => {
    await create(small);
    expect(body(await create(small)).errors?.[0].message).toBe(
      'A hall with this name already exists',
    );
  });

  it('are for admins only', async () => {
    const staff = await t.loginAs('staff@mail.com', UserRole.STAFF);
    expect(errorCode(await create(small, ''))).toBe('UNAUTHENTICATED');
    expect(errorCode(await create(small, staff))).toBe('FORBIDDEN');
    expect(errorCode(await t.gql('{ halls { id } }', staff))).toBe('FORBIDDEN');

    await create(small);
    const res = await t.gql('{ halls { name } }', admin);
    expect(body(res).data.halls).toEqual([{ name: 'Hall 1' }]);
  });
});
