import 'reflect-metadata';
import { join } from 'node:path';
import { DataSource, DataSourceOptions } from 'typeorm';
import { User } from './user/entities/user.entity';
import { Booking } from './booking/entities/booking.entity';
import { Room } from './rooms/entities/room.entity';

// A function, so the app reads process.env after ConfigModule has loaded .env
export const dataSourceOptions = (): DataSourceOptions => ({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  username: process.env.POSTGRES_USER,
  password: process.env.POSTGRES_PASSWORD,
  database: process.env.POSTGRES_DB,
  entities: [User, Booking, Room],
  migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
  migrationsRun: true,
  synchronize: false,
});

// Used by the TypeORM CLI (npm run migration:*)
export default new DataSource(dataSourceOptions());
