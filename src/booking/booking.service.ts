import { Injectable, NotImplementedException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Booking } from './booking.entity';
import { SeatsUnavailable } from './booking.results';

@Injectable()
export class BookingService {
  constructor(private readonly db: DataSource) {}

  /**
   * Holds seats for 10 minutes. Calling it again replaces the earlier hold.
   *
   * TODO (task 11): write this as one `this.db.transaction(async (tx) => ...)`,
   * following the 9 steps of `holdSeats` in docs/backend-plan.md, section 4.
   *
   * - Throw BadRequestException when a rule is broken (steps 1, 3 and 5), or
   *   when a seat does not belong to the show.
   * - Return `{ seatIds }` with only the taken seats, in order, when step 8
   *   finds any. Returning commits the transaction, so check before you write.
   * - Inside the transaction use only `tx`. `this.db` takes a second connection,
   *   and under load the pool runs out while everyone waits for one.
   */
  holdSeats(
    userId: number,
    showId: number,
    seatIds: number[],
  ): Promise<Booking | SeatsUnavailable> {
    void [this.db, userId, showId, seatIds]; // remove this line
    throw new NotImplementedException();
  }
}
