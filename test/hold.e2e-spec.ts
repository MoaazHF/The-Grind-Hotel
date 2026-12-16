import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Booking } from '../src/booking/booking.entity';
import { SeatsUnavailable } from '../src/booking/booking.results';
import { BookingService } from '../src/booking/booking.service';
import { SeatState } from '../src/catalog/seat-state';
import { dataSourceOptions } from '../src/data-source';
import { body, errorCode, startApp } from './helpers';

// Seats of show 1: 1 to 5 are row A (standard), 6 to 10 are row B (VIP).
// Seats of show 2: 11 to 20, the same way.
describe('Holding seats (e2e)', () => {
  let t: Awaited<ReturnType<typeof startApp>>;
  let db: DataSource; // has more connections than the app
  let service: BookingService;

  beforeAll(async () => {
    t = await startApp();
    db = await new DataSource({
      ...dataSourceOptions(),
      migrationsRun: false,
      extra: { max: 50 },
    } as ReturnType<typeof dataSourceOptions>).initialize();
    service = new BookingService(db);
  });
  afterAll(async () => {
    await db?.destroy();
    await t.app.close();
  });

  beforeEach(async () => {
    await t.clean();
    await t.addMovie();
    await t.addHall('Hall 1');
    await t.addHall('Hall 2');
    await t.addShow(24, 1, 1);
    await t.addShow(24, 1, 2);
    await db.query(`UPDATE shows SET status = 'SCHEDULED'`);
    await db.query(`
      INSERT INTO users (first_name, last_name, email, password, phone_number)
      SELECT 'a', 'b', 'u' || n || '@mail.com', 'x', '1'
      FROM generate_series(1, 100) n
    `);
  });

  const hold = async (userId: number, showId: number, seatIds: number[]) =>
    service.holdSeats(userId, showId, seatIds);
  const held = (result: Booking | SeatsUnavailable) => {
    if ('seatIds' in result) {
      throw new Error(`Seats are taken: ${result.seatIds.join()}`);
    }
    return result;
  };
  const isHeld = (result: Booking | SeatsUnavailable) => !('seatIds' in result);

  const expectRefused = async (result: Promise<unknown>) => {
    const error: unknown = await result.then(
      () => 'it was allowed',
      (e: unknown) => e,
    );
    if (!(error instanceof NotFoundException)) {
      expect(error).toBeInstanceOf(BadRequestException);
    }
  };

  /** The seats a user holds or owns. */
  const seatsOf = async (userId: number): Promise<number[]> => {
    const rows: { seat_id: number }[] = await db.query(
      `SELECT seat_id FROM show_seats JOIN bookings b ON b.id = booking_id
       WHERE user_id = $1 ORDER BY seat_id`,
      [userId],
    );
    return rows.map((row) => row.seat_id);
  };
  const statusesOf = async (userId: number): Promise<string[]> => {
    const rows: { status: string }[] = await db.query(
      'SELECT status FROM bookings WHERE user_id = $1 ORDER BY id',
      [userId],
    );
    return rows.map((row) => row.status);
  };

  /** A finished sale, without going through the code under test. */
  const sell = async (userId: number, seatIds: number[]) => {
    const [{ id }]: { id: number }[] = await db.query(
      `INSERT INTO bookings (user_id, show_id, status, seat_count,
         standard_price, vip_extra, total_price, expires_at)
       VALUES ($1, 1, 'CONFIRMED', $2, 1, 1, 1, now()) RETURNING id`,
      [userId, seatIds.length],
    );
    await db.query(
      `UPDATE show_seats SET status = 'SOLD', booking_id = $1
       WHERE show_id = 1 AND seat_id = ANY($2)`,
      [id, seatIds],
    );
  };
  /** Ends every hold, as if 10 minutes had passed. */
  const expireHolds = async () => {
    await db.query(`UPDATE bookings SET expires_at = now() - interval '1 s'
                    WHERE status = 'PENDING'`);
    await db.query(`UPDATE show_seats SET hold_expires_at = now() - interval '1 s'
                    WHERE status = 'HELD'`);
  };

  describe('the database', () => {
    it('rejects a sold seat without a booking', async () => {
      await expect(
        db.query(`UPDATE show_seats SET status = 'SOLD'`),
      ).rejects.toThrow('show_seats_state_ck');
    });

    it('rejects a second open hold, and a seat of another show', async () => {
      const insert = () =>
        db.query(`INSERT INTO bookings (user_id, show_id, seat_count,
            standard_price, vip_extra, total_price, expires_at)
          VALUES (1, 1, 1, 1, 1, 1, now())`);
      await insert();
      await expect(insert()).rejects.toThrow('bookings_one_hold_uq');
      await expect(
        db.query(`UPDATE show_seats SET status = 'SOLD', booking_id = 1
                  WHERE show_id = 2`),
      ).rejects.toThrow('foreign key');
    });
  });

  describe('step 1: the input', () => {
    it.each([
      ['no seats', []],
      ['9 seats', [1, 2, 3, 4, 5, 6, 7, 8, 9]],
      ['the same seat twice', [1, 1]],
      ['a seat of another show', [1, 11]],
    ])('refuses %s', async (_, seatIds) => {
      await expectRefused(hold(1, 1, seatIds));
      expect(await seatsOf(1)).toEqual([]);
    });
  });

  describe('step 2: the user', () => {
    it('lets two tabs take turns, so only the last hold stays', async () => {
      await Promise.all(
        Array.from({ length: 10 }, async (_, i) =>
          held(await hold(1, 1, [i + 1])),
        ),
      );
      const statuses = await statusesOf(1);
      expect(statuses.filter((s) => s === 'PENDING')).toHaveLength(1);
      expect(await seatsOf(1)).toHaveLength(1);
    });
  });

  describe('step 3: the show', () => {
    it.each([
      ['a draft', `UPDATE shows SET status = 'DRAFT'`],
      ['a cancelled show', `UPDATE shows SET status = 'CANCELLED'`],
      ['a started show', `UPDATE shows SET starts_at = now()`],
    ])('refuses %s', async (_, change) => {
      await db.query(change);
      await expectRefused(hold(1, 1, [1]));
    });

    it('refuses an unknown show', () => expectRefused(hold(1, 99, [1])));

    it('waits for an admin who is cancelling the show', async () => {
      const admin = db.createQueryRunner();
      await admin.startTransaction();
      await admin.query(`UPDATE shows SET status = 'CANCELLED' WHERE id = 1`);

      const refused = expectRefused(hold(1, 1, [1]));
      await new Promise((resolve) => setTimeout(resolve, 300));
      await admin.commitTransaction();
      await admin.release();
      await refused;
    });
  });

  describe('steps 4, 6 and 7: replacing a hold', () => {
    it('moves the hold to other seats, keeping the shared ones', async () => {
      held(await hold(1, 1, [1, 2]));
      const second = held(await hold(1, 1, [2, 3]));
      expect(second.seatCount).toBe(2);
      expect(await seatsOf(1)).toEqual([2, 3]);
      expect(await statusesOf(1)).toEqual(['CANCELLED', 'PENDING']);
    });

    it('allows one hold in the whole cinema', async () => {
      held(await hold(1, 1, [1, 2]));
      held(await hold(1, 2, [11]));
      expect(await seatsOf(1)).toEqual([11]);
      expect(isHeld(await hold(2, 1, [1, 2]))).toBe(true);
    });

    it('replaces an expired hold without touching seats others took', async () => {
      held(await hold(1, 1, [1, 2]));
      await expireHolds();
      held(await hold(2, 1, [1]));
      held(await hold(1, 1, [3]));
      expect(await seatsOf(2)).toEqual([1]);
      expect(await seatsOf(1)).toEqual([3]);
    });
  });

  describe('step 5: at most 8 seats per show', () => {
    it('counts the seats already bought', async () => {
      await sell(1, [1, 2, 3, 4, 5]);
      await expectRefused(hold(1, 1, [6, 7, 8, 9]));
      expect(isHeld(await hold(1, 1, [6, 7, 8]))).toBe(true);
    });

    it('does not count an open hold, or other shows', async () => {
      held(await hold(1, 1, [1, 2, 3, 4, 5]));
      expect(isHeld(await hold(1, 1, [4, 5, 6, 7, 8, 9]))).toBe(true);
      await sell(2, [1, 2, 3]);
      const seats = [11, 12, 13, 14, 15, 16, 17, 18];
      expect(isHeld(await hold(2, 2, seats))).toBe(true);
    });
  });

  describe('step 8: taken seats', () => {
    it('names the taken seats, and keeps the old hold', async () => {
      held(await hold(1, 1, [1]));
      await sell(2, [5]);
      held(await hold(3, 1, [4]));
      await db.query(
        `UPDATE show_seats SET status = 'BLOCKED' WHERE seat_id = 3`,
      );

      expect(await hold(1, 1, [5, 4, 3, 2, 1])).toEqual({ seatIds: [3, 4, 5] });
      expect(await seatsOf(1)).toEqual([1]);
      expect(await statusesOf(1)).toEqual(['PENDING']);
    });

    it('gives an expired hold to someone else', async () => {
      held(await hold(1, 1, [1]));
      expect(isHeld(await hold(2, 1, [1]))).toBe(false);
      await expireHolds();

      const res = await t.gql('{ seatMap(showId: 1) { status } }');
      const [first] = body<SeatState[]>(res).data.seatMap;
      expect(first.status).toBe('AVAILABLE');
      expect(isHeld(await hold(2, 1, [1]))).toBe(true);
    });
  });

  describe('step 9: the booking', () => {
    it('copies the prices and holds the seats for 10 minutes', async () => {
      const booking = held(await hold(1, 1, [6, 1]));
      expect(booking).toMatchObject({
        userId: 1,
        showId: 1,
        status: 'PENDING',
        seatCount: 2,
        standardPrice: 100.1,
        vipExtra: 50.2,
        totalPrice: 250.4,
      });
      const minutes = (booking.expiresAt.getTime() - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(9.8);
      expect(minutes).toBeLessThan(10.2);

      const rows: unknown = await db.query(
        `SELECT seat_id, status, booking_id, hold_expires_at FROM show_seats
         WHERE status <> 'AVAILABLE' ORDER BY seat_id`,
      );
      const seat = {
        status: 'HELD',
        booking_id: booking.id,
        hold_expires_at: booking.expiresAt,
      };
      expect(rows).toEqual([
        { seat_id: 1, ...seat },
        { seat_id: 6, ...seat },
      ]);
    });
  });

  describe('many users at once', () => {
    it('gives one seat to exactly 1 of 100 users', async () => {
      const results = await Promise.all(
        Array.from({ length: 100 }, (_, i) => hold(i + 1, 1, [1])),
      );
      expect(results.filter(isHeld)).toHaveLength(1);
      expect(results.filter((r) => !isHeld(r))).toEqual(
        Array(99).fill({ seatIds: [1] }),
      );
    });

    it('never deadlocks, in any seat order and between shows', async () => {
      // Every user keeps moving between both shows, with overlapping seats
      const seatsIn = (show: number, i: number) => {
        const seats = [0, 1, 2].map((n) => ((i + n * 3) % 10) + 1);
        const ids = seats.map((seat) => seat + (show - 1) * 10);
        return i % 2 ? ids : ids.reverse();
      };
      await Promise.all(
        Array.from({ length: 50 }, async (_, i) => {
          for (let round = 0; round < 6; round++) {
            const show = 1 + ((i + round) % 2);
            await hold(i + 1, show, seatsIn(show, i + round));
          }
        }),
      );

      // Every open hold has exactly its own seats, and no seat is left over
      const [left]: unknown[] = await db.query(`
        SELECT count(*) FILTER (WHERE b.status = 'PENDING')::int > 0 AS some,
               count(*) FILTER (WHERE b.seat_count <> held.seats)::int AS wrong,
               count(*) FILTER (WHERE b.status <> 'PENDING')::int AS closed
        FROM (SELECT booking_id, count(*) AS seats FROM show_seats
              WHERE status = 'HELD' GROUP BY booking_id) held
        JOIN bookings b ON b.id = held.booking_id
      `);
      expect(left).toEqual({ some: true, wrong: 0, closed: 0 });
    }, 30_000);
  });

  describe('the API', () => {
    const mutation = `mutation { holdSeats(showId: 1, seatIds: [1]) {
      __typename
      ... on Booking { status totalPrice }
      ... on SeatsUnavailable { seatIds }
    } }`;

    it('needs a login', async () => {
      expect(errorCode(await t.gql(mutation))).toBe('UNAUTHENTICATED');
    });

    it('returns the booking, or the taken seats', async () => {
      const sara = await t.loginAs('sara@mail.com');
      const omar = await t.loginAs('omar@mail.com');
      expect(body(await t.gql(mutation, sara)).data?.holdSeats).toEqual({
        __typename: 'Booking',
        status: 'PENDING',
        totalPrice: 100.1,
      });
      expect(body(await t.gql(mutation, omar)).data?.holdSeats).toEqual({
        __typename: 'SeatsUnavailable',
        seatIds: [1],
      });
    });
  });
});
