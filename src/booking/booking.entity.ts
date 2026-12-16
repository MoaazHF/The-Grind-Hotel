import {
  Field,
  Float,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Show } from '../catalog/show.entity';
import { moneyColumn } from '../common/money';
import { User } from '../user/entities/user.entity';

export enum BookingStatus {
  PENDING = 'PENDING', // seats are held, not paid yet
  CONFIRMED = 'CONFIRMED',
  CANCELLED = 'CANCELLED',
  EXPIRED = 'EXPIRED',
}
registerEnumType(BookingStatus, { name: 'BookingStatus' });

export enum CancelledBy {
  CUSTOMER = 'CUSTOMER',
  CINEMA = 'CINEMA',
}

@Entity('bookings')
// Lets show_seats and tickets prove they belong to the same show
@Unique('bookings_show_uq', ['id', 'showId'])
@Index('bookings_user_idx', ['userId', 'createdAt'])
@Index('bookings_show_idx', ['showId'])
@Index('bookings_expiry_idx', ['expiresAt'], { where: "status = 'PENDING'" })
// One open hold per user, in the whole cinema
@Index('bookings_one_hold_uq', ['userId'], {
  unique: true,
  where: "status = 'PENDING'",
})
@Check('bookings_seat_count_ck', 'seat_count BETWEEN 1 AND 8')
@Check('bookings_total_ck', 'total_price > 0')
@Check(
  'bookings_cancelled_ck',
  "(status = 'CANCELLED') = (cancelled_by IS NOT NULL)",
)
@ObjectType()
export class Booking {
  @PrimaryGeneratedColumn()
  @Field(() => Int)
  id: number;

  @ManyToOne(() => User, { nullable: false })
  user: User;

  @Column()
  userId: number;

  @ManyToOne(() => Show, { nullable: false })
  show: Show;

  @Column()
  showId: number;

  @Column({
    type: 'enum',
    enum: BookingStatus,
    enumName: 'booking_status',
    default: BookingStatus.PENDING,
  })
  @Field(() => BookingStatus)
  status: BookingStatus;

  @Column({
    type: 'enum',
    enum: CancelledBy,
    enumName: 'cancelled_by',
    nullable: true,
  })
  cancelledBy: CancelledBy | null;

  @Column('smallint')
  @Field(() => Int)
  seatCount: number;

  // Both prices are copied from the show, so customers pay what they were shown
  @Column(moneyColumn)
  standardPrice: number;

  @Column(moneyColumn)
  vipExtra: number;

  @Column(moneyColumn)
  @Field(() => Float)
  totalPrice: number;

  @Column('timestamptz')
  @Field({ description: 'When the hold ends, if it is still PENDING' })
  expiresAt: Date;

  @Column('timestamptz', { nullable: true })
  confirmedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  @Field()
  createdAt: Date;
}
