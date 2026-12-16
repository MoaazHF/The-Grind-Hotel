import { Injectable } from '@nestjs/common';
import DataLoader from 'dataloader';
import { User } from '../user/entities/user.entity';
import { Show } from './show.entity';
import { ShowsService } from './shows.service';

type Request = { user?: User };

/** Loads the shows of many movies in one query. One loader per request. */
@Injectable()
export class CatalogLoaders {
  private readonly upcomingShows = new WeakMap<
    Request,
    DataLoader<number, Show[]>
  >();

  constructor(private readonly showsService: ShowsService) {}

  upcomingShowsOf(movieId: number, request: Request): Promise<Show[]> {
    let loader = this.upcomingShows.get(request);
    if (!loader) {
      loader = new DataLoader(async (movieIds) => {
        const shows = await this.showsService.findUpcoming(
          movieIds,
          request.user,
        );
        return movieIds.map((id) => shows.filter((s) => s.movieId === id));
      });
      this.upcomingShows.set(request, loader);
    }
    return loader.load(movieId);
  }
}
