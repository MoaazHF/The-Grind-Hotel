import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { rejectDuplicate } from '../common/errors';
import { CreateHallInput } from './dto/create-hall.input';
import { Hall } from './hall.entity';
import { Seat, SeatType } from './seat.entity';

@Injectable()
export class HallsService {
  constructor(private readonly db: DataSource) {}

  findAll(): Promise<Hall[]> {
    return this.db.getRepository(Hall).find({ order: { name: 'ASC' } });
  }

  create(input: CreateHallInput): Promise<Hall> {
    const seats = layOutSeats(input);
    const { name, cleaningMin } = input;
    return this.db.transaction(async (tx) => {
      const hall = await rejectDuplicate(
        tx.save(tx.create(Hall, { name, cleaningMin })),
        'A hall with this name already exists',
      );
      await tx.insert(
        Seat,
        seats.map((seat) => ({ ...seat, hallId: hall.id })),
      );
      return hall;
    });
  }
}

function layOutSeats(input: CreateHallInput) {
  const vipRows = new Set(input.vipRows);
  const wheelchairSeats = new Set(input.wheelchairSeats);

  const seats: Pick<Seat, 'rowLabel' | 'seatNumber' | 'type'>[] = [];
  for (let row = 0; row < input.rows; row++) {
    const rowLabel = String.fromCharCode('A'.charCodeAt(0) + row);
    const rowType = vipRows.delete(rowLabel) ? SeatType.VIP : SeatType.STANDARD;
    for (let seatNumber = 1; seatNumber <= input.seatsPerRow; seatNumber++) {
      const isWheelchair = wheelchairSeats.delete(`${rowLabel}${seatNumber}`);
      const type = isWheelchair ? SeatType.WHEELCHAIR : rowType;
      seats.push({ rowLabel, seatNumber, type });
    }
  }

  // Whatever was not matched is a typing mistake
  const unknown = [...vipRows, ...wheelchairSeats];
  if (unknown.length) {
    throw new BadRequestException(`Not in this hall: ${unknown.join(', ')}`);
  }
  return seats;
}
