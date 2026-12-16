import { Args, Int, Mutation, Resolver } from '@nestjs/graphql';
import { CurrentUser } from '../auth/auth.decorators';
import { User } from '../user/entities/user.entity';
import { Booking } from './booking.entity';
import { HoldSeatsResult, SeatsUnavailable } from './booking.results';
import { BookingService } from './booking.service';

@Resolver(() => Booking)
export class BookingResolver {
  constructor(private readonly bookingService: BookingService) {}

  @Mutation(() => HoldSeatsResult)
  holdSeats(
    @Args('showId', { type: () => Int }) showId: number,
    @Args('seatIds', { type: () => [Int] }) seatIds: number[],
    @CurrentUser() user: User,
  ): Promise<Booking | SeatsUnavailable> {
    return this.bookingService.holdSeats(user.id, showId, seatIds);
  }
}
