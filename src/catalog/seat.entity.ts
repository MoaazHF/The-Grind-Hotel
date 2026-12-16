import { registerEnumType } from '@nestjs/graphql';
import {
  Check,
  Column,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Hall } from './hall.entity';

export enum SeatType {
  STANDARD = 'STANDARD',
  VIP = 'VIP',
  WHEELCHAIR = 'WHEELCHAIR',
}
registerEnumType(SeatType, { name: 'SeatType' });

@Entity('seats')
@Unique('seats_place_uq', ['hallId', 'rowLabel', 'seatNumber'])
@Check('seats_number_ck', 'seat_number > 0')
export class Seat {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => Hall, { nullable: false })
  hall: Hall;

  @Column()
  hallId: number;

  @Column({ length: 2 })
  rowLabel: string;

  @Column('smallint')
  seatNumber: number;

  @Column({
    type: 'enum',
    enum: SeatType,
    enumName: 'seat_type',
    default: SeatType.STANDARD,
  })
  type: SeatType;
}
