import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { HallsService } from './catalog/halls.service';
import { AgeRating } from './catalog/movie.entity';
import { MoviesService } from './catalog/movies.service';
import { ShowsService } from './catalog/shows.service';
import { User } from './user/entities/user.entity';
import { UserRole } from './user/user.enum';

const MOVIES = [
  ['The Last Ferry', 'Drama', 112, AgeRating.AGE_12],
  ['Orbit Nine', 'Science fiction', 134, AgeRating.PG],
  ['Cousins of Shubra', 'Comedy', 98, AgeRating.G],
  ['Night Shift', 'Horror', 105, AgeRating.AGE_18],
] as const;
const HOURS = [13, 17, 21];
const DAYS = 7;

/** Fills an empty database with movies, halls and a week of shows. */
async function seed() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  try {
    const movies = app.get(MoviesService);
    const halls = app.get(HallsService);
    const shows = app.get(ShowsService);
    const admin = { role: UserRole.ADMIN } as User;

    if ((await movies.findAll(1, admin)).length) {
      console.log('There are movies already, so nothing was added.');
      return;
    }

    const movieIds: number[] = [];
    for (const [title, genre, durationMin, ageRating] of MOVIES) {
      const description = `${title}: a sample movie.`;
      const movie = { title, description, genre, durationMin, ageRating };
      movieIds.push((await movies.create(movie)).id);
    }

    const size = { rows: 8, seatsPerRow: 12, cleaningMin: 20 };
    const seats = { vipRows: ['G', 'H'], wheelchairSeats: ['A1', 'A12'] };
    const hallIds = [
      (await halls.create({ name: 'Hall 1', ...size, ...seats })).id,
      (await halls.create({ name: 'Hall 2', ...size, ...seats })).id,
    ];

    let count = 0;
    for (let day = 1; day <= DAYS; day++) {
      for (const hour of HOURS) {
        for (const hallId of hallIds) {
          const startsAt = new Date();
          startsAt.setDate(startsAt.getDate() + day);
          startsAt.setHours(hour, 0, 0, 0);
          const show = await shows.create(
            {
              movieId: movieIds[count++ % movieIds.length],
              hallId,
              startsAt,
              adsMin: 20,
              standardPrice: hour < 17 ? 120 : 160,
              vipExtra: 80,
            },
            admin,
          );
          await shows.publish(show.id, admin);
        }
      }
    }
    console.log(`Added ${movieIds.length} movies, 2 halls and ${count} shows.`);
  } finally {
    await app.close();
  }
}
void seed();
