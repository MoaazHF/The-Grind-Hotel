import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogLoaders } from './catalog.loaders';
import { HallsResolver } from './halls.resolver';
import { HallsService } from './halls.service';
import { Movie } from './movie.entity';
import { MoviesResolver } from './movies.resolver';
import { MoviesService } from './movies.service';
import { ShowsResolver } from './shows.resolver';
import { ShowsService } from './shows.service';

@Module({
  imports: [TypeOrmModule.forFeature([Movie])],
  providers: [
    MoviesResolver,
    MoviesService,
    HallsResolver,
    HallsService,
    ShowsResolver,
    ShowsService,
    CatalogLoaders,
  ],
})
export class CatalogModule {}
