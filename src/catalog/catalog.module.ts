import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HallsResolver } from './halls.resolver';
import { HallsService } from './halls.service';
import { Movie } from './movie.entity';
import { MoviesResolver } from './movies.resolver';
import { MoviesService } from './movies.service';

@Module({
  imports: [TypeOrmModule.forFeature([Movie])],
  providers: [MoviesResolver, MoviesService, HallsResolver, HallsService],
})
export class CatalogModule {}
