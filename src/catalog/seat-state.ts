import {
  Field,
  Float,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import { SeatType } from './seat.entity';

// Never says why a seat is unavailable, or who has it
export enum SeatAvailability {
  AVAILABLE = 'AVAILABLE',
  UNAVAILABLE = 'UNAVAILABLE',
}
registerEnumType(SeatAvailability, { name: 'SeatAvailability' });

/** A seat on the public seat map of one show. */
@ObjectType()
export class SeatState {
  @Field(() => Int)
  seatId: number;

  @Field()
  rowLabel: string;

  @Field(() => Int)
  seatNumber: number;

  @Field(() => SeatType)
  type: SeatType;

  @Field(() => Float)
  price: number;

  @Field(() => SeatAvailability)
  status: SeatAvailability;
}
