import 'reflect-metadata';
import { join } from 'node:path';
import { DataSource, DataSourceOptions } from 'typeorm';
import { User } from './user/entities/user.entity';
import { Booking } from './booking/booking.entity';
import { Hall } from './catalog/hall.entity';
import { Movie } from './catalog/movie.entity';
import { Seat } from './catalog/seat.entity';
import { Show } from './catalog/show.entity';
import { ShowSeat } from './catalog/show-seat.entity';
import { SnakeNamingStrategy } from './snake-naming.strategy';

// A function, so the app reads process.env after ConfigModule has loaded .env
export const dataSourceOptions = (): DataSourceOptions => ({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  username: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  database: process.env.POSTGRES_DB,
  namingStrategy: new SnakeNamingStrategy(),
  entities: [User, Movie, Hall, Seat, Show, ShowSeat, Booking],
  migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
  migrationsRun: true,
  synchronize: false,
});

// Used by the TypeORM CLI (npm run migration:*)
export default new DataSource(dataSourceOptions());
