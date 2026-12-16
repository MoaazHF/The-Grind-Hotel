import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, MoreThan } from 'typeorm';
import { Booking } from '../booking/booking.entity';
import { rejectConflict } from '../common/errors';
import { User } from '../user/entities/user.entity';
import { isAdmin } from '../user/user.enum';
import { CreateShowInput, UpdateShowInput } from './dto/show.input';
import { Hall } from './hall.entity';
import { Movie } from './movie.entity';
import { SeatState } from './seat-state';
import { Show, ShowStatus } from './show.entity';
import { ShowSeat } from './show-seat.entity';

const HALL_BUSY = 'The hall is busy at that time';
const SCHEDULE = ['movieId', 'hallId', 'startsAt', 'adsMin'] as const;

// Every show we return has these, so listing shows needs no extra queries
const relations = { movie: true, hall: true };

@Injectable()
export class ShowsService {
  constructor(private readonly db: DataSource) {}

  findUpcoming(movieIds: readonly number[], viewer?: User): Promise<Show[]> {
    const { DRAFT, SCHEDULED } = ShowStatus;
    return this.db.getRepository(Show).find({
      where: {
        movieId: In(movieIds),
        startsAt: MoreThan(new Date()),
        status: In(isAdmin(viewer) ? [DRAFT, SCHEDULED] : [SCHEDULED]),
      },
      order: { startsAt: 'ASC' },
      relations,
    });
  }

  async findOne(id: number, viewer?: User): Promise<Show> {
    const show = await this.db.getRepository(Show).findOne({
      where: isAdmin(viewer)
        ? { id }
        : { id, status: ShowStatus.SCHEDULED, movie: { isActive: true } },
      relations,
    });
    if (!show) {
      throw new NotFoundException(`Show ${id} not found`);
    }
    return show;
  }

  async seatMap(showId: number, viewer?: User): Promise<SeatState[]> {
    await this.findOne(showId, viewer);
    return this.db.query(
      `SELECT seat.id AS "seatId",
              seat.row_label AS "rowLabel",
              seat.seat_number AS "seatNumber",
              seat.type,
              CASE WHEN seat.type = 'VIP'
                THEN show.standard_price + show.vip_extra
                ELSE show.standard_price
              END::float AS price,
              CASE WHEN show_seats.status = 'AVAILABLE'
                OR show_seats.hold_expires_at <= clock_timestamp()
                THEN 'AVAILABLE' ELSE 'UNAVAILABLE'
              END AS status
       FROM show_seats
       JOIN seats seat ON seat.id = show_seats.seat_id
       JOIN shows show ON show.id = show_seats.show_id
       WHERE show_seats.show_id = $1
       ORDER BY seat.row_label, seat.seat_number`,
      [showId],
    );
  }

  async create(input: CreateShowInput, admin: User): Promise<Show> {
    const id = await this.db.transaction(async (tx) => {
      const hallFreeAt = await this.reserveHall(tx, input);
      const show = await rejectConflict(
        tx.save(tx.create(Show, { ...input, hallFreeAt })),
        HALL_BUSY,
      );
      await this.addSeats(tx, show);
      return show.id;
    });
    return this.findOne(id, admin);
  }

  async update(
    { id, ...changes }: UpdateShowInput,
    admin: User,
  ): Promise<Show> {
    await this.db.transaction(async (tx) => {
      const show = await this.lockUpcoming(tx, id);
      const oldHallId = show.hallId;
      const moves = SCHEDULE.some(
        (key) => changes[key] !== undefined && +changes[key] !== +show[key],
      );

      tx.merge(Show, show, changes);
      if (moves) {
        if (await tx.existsBy(Booking, { showId: id })) {
          throw new BadRequestException(
            'This show has bookings, so only its prices can change',
          );
        }
        show.hallFreeAt = await this.reserveHall(tx, show);
      }
      await rejectConflict(tx.save(show), HALL_BUSY);
      if (show.hallId !== oldHallId) {
        await tx.delete(ShowSeat, { showId: id });
        await this.addSeats(tx, show);
      }
    });
    return this.findOne(id, admin);
  }

  async publish(id: number, admin: User): Promise<Show> {
    await this.db.transaction(async (tx) => {
      const show = await this.lockUpcoming(tx, id);
      show.status = ShowStatus.SCHEDULED;
      await tx.save(show);
    });
    return this.findOne(id, admin);
  }

  private async lockUpcoming(tx: EntityManager, id: number): Promise<Show> {
    const show = await tx.findOne(Show, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!show) {
      throw new NotFoundException(`Show ${id} not found`);
    }
    if (show.status === ShowStatus.CANCELLED) {
      throw new BadRequestException('This show is cancelled');
    }
    if (show.startsAt <= new Date()) {
      throw new BadRequestException('This show has already started');
    }
    return show;
  }

  /** Returns when the hall is free again. */
  private async reserveHall(
    tx: EntityManager,
    show: Pick<Show, (typeof SCHEDULE)[number]>,
  ): Promise<Date> {
    if (show.startsAt <= new Date()) {
      throw new BadRequestException('A show must start in the future');
    }
    // So the movie's length cannot change before we save
    const movie = await tx.findOne(Movie, {
      where: { id: show.movieId },
      lock: { mode: 'pessimistic_read' },
    });
    if (!movie) {
      throw new NotFoundException(`Movie ${show.movieId} not found`);
    }
    // One show at a time per hall. Two overlapping inserts at the same moment
    // would wait for each other, and PostgreSQL would report a deadlock.
    const hall = await tx.findOne(Hall, {
      where: { id: show.hallId },
      lock: { mode: 'for_no_key_update' },
    });
    if (!hall) {
      throw new NotFoundException(`Hall ${show.hallId} not found`);
    }
    const minutes = show.adsMin + movie.durationMin + hall.cleaningMin;
    return new Date(show.startsAt.getTime() + minutes * 60_000);
  }

  private addSeats(tx: EntityManager, show: Show): Promise<unknown> {
    return tx.query(
      `INSERT INTO show_seats (show_id, seat_id)
       SELECT $1, id FROM seats WHERE hall_id = $2`,
      [show.id, show.hallId],
    );
  }
}
