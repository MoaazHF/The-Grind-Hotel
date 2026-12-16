import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, MoreThan, Not, Repository } from 'typeorm';
import { pageOptions } from '../common/page';
import { User } from '../user/entities/user.entity';
import { UserRole } from '../user/user.enum';
import { CreateMovieInput, UpdateMovieInput } from './dto/movie.input';
import { Movie } from './movie.entity';
import { Show, ShowStatus } from './show.entity';

/** Only admins see hidden movies. */
const visibleTo = (viewer?: User) =>
  viewer?.role === UserRole.ADMIN ? {} : { isActive: true };

@Injectable()
export class MoviesService {
  constructor(@InjectRepository(Movie) private movies: Repository<Movie>) {}

  findAll(page: number, viewer?: User): Promise<Movie[]> {
    return this.movies.find({
      ...pageOptions(page),
      where: visibleTo(viewer),
      order: { title: 'ASC', id: 'ASC' },
    });
  }

  async findOne(id: number, viewer?: User): Promise<Movie> {
    const movie = await this.movies.findOneBy({ id, ...visibleTo(viewer) });
    if (!movie) {
      throw new NotFoundException(`Movie ${id} not found`);
    }
    return movie;
  }

  create(input: CreateMovieInput): Promise<Movie> {
    return this.movies.save(this.movies.create(input));
  }

  async update(
    { id, ...changes }: UpdateMovieInput,
    admin: User,
  ): Promise<Movie> {
    await this.movies.manager.transaction(async (tx) => {
      const movie = await tx.findOne(Movie, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      const { durationMin } = changes;
      if (movie && durationMin && durationMin !== movie.durationMin) {
        await this.rejectIfScheduled(tx, id);
      }
      await tx.update(Movie, id, changes);
    });
    return this.findOne(id, admin);
  }

  // Each show has reserved its hall for the old length
  private async rejectIfScheduled(tx: EntityManager, movieId: number) {
    const scheduled = await tx.existsBy(Show, {
      movieId,
      status: Not(ShowStatus.CANCELLED),
      hallFreeAt: MoreThan(new Date()),
    });
    if (scheduled) {
      throw new BadRequestException(
        'The length of a movie with upcoming shows cannot change',
      );
    }
  }
}
