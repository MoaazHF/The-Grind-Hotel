import { createUnionType, Field, Int, ObjectType } from '@nestjs/graphql';
import { Booking } from './booking.entity';

/** Someone else was faster. Nothing changed, and an earlier hold is kept. */
@ObjectType()
export class SeatsUnavailable {
  @Field(() => [Int], { description: 'The seats that are taken' })
  seatIds: number[];
}

export const HoldSeatsResult = createUnionType({
  name: 'HoldSeatsResult',
  types: () => [Booking, SeatsUnavailable] as const,
  resolveType: (value) => ('seatIds' in value ? SeatsUnavailable : Booking),
});
