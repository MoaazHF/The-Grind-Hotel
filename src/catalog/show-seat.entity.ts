import { Column, Entity, ManyToOne, PrimaryColumn } from 'typeorm';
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
}
