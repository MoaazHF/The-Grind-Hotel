import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { Booking } from '../booking/booking.entity';
import { Seat } from './seat.entity';
import { Show } from './show.entity';

export enum SeatStatus {
  AVAILABLE = 'AVAILABLE',
  HELD = 'HELD',
  SOLD = 'SOLD',
  BLOCKED = 'BLOCKED', // broken or reserved
}

/** One seat in one show. To sell a seat, lock its row here. */
@Entity('show_seats')
@Index('show_seats_booking_idx', ['bookingId'])
@Check(
  'show_seats_state_ck',
  `CASE status
    WHEN 'AVAILABLE' THEN booking_id IS NULL     AND hold_expires_at IS NULL
    WHEN 'HELD'      THEN booking_id IS NOT NULL AND hold_expires_at IS NOT NULL
    WHEN 'SOLD'      THEN booking_id IS NOT NULL AND hold_expires_at IS NULL
    WHEN 'BLOCKED'   THEN booking_id IS NULL     AND hold_expires_at IS NULL
  END`,
)
export class ShowSeat {
  @PrimaryColumn()
  showId: number;

  @PrimaryColumn()
  seatId: number;

  @ManyToOne(() => Show, { nullable: false })
  show: Show;

  @ManyToOne(() => Seat, { nullable: false })
  seat: Seat;

  @Column({
    type: 'enum',
    enum: SeatStatus,
    enumName: 'seat_status',
    default: SeatStatus.AVAILABLE,
  })
  status: SeatStatus;

  // Both columns, so a seat can never point to a booking of another show
  @ManyToOne(() => Booking)
  @JoinColumn([
    { name: 'booking_id', referencedColumnName: 'id' },
    { name: 'show_id', referencedColumnName: 'showId' },
  ])
  booking: Booking | null;

  @Column('int', { nullable: true })
  bookingId: number | null;

  // Also here, because "is this hold over?" must be read from the locked row
  @Column('timestamptz', { nullable: true })
  holdExpiresAt: Date | null;
}
