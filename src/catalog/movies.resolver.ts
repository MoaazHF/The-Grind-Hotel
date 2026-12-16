import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators';
import { User } from '../user/entities/user.entity';
import { UserRole } from '../user/user.enum';
import { CreateMovieInput, UpdateMovieInput } from './dto/movie.input';
import { Movie } from './movie.entity';
import { MoviesService } from './movies.service';

@Resolver(() => Movie)
export class MoviesResolver {
  constructor(private readonly moviesService: MoviesService) {}

  @Public()
  @Query(() => [Movie], { name: 'movies' })
  movies(
    @Args('page', { type: () => Int, defaultValue: 1 }) page: number,
    @CurrentUser() viewer?: User,
  ): Promise<Movie[]> {
    return this.moviesService.findAll(page, viewer);
  }

  @Public()
  @Query(() => Movie, { name: 'movie' })
  movie(
    @Args('id', { type: () => Int }) id: number,
    @CurrentUser() viewer?: User,
  ): Promise<Movie> {
    return this.moviesService.findOne(id, viewer);
  }

  @Roles(UserRole.ADMIN)
  @Mutation(() => Movie)
  createMovie(@Args('input') input: CreateMovieInput): Promise<Movie> {
    return this.moviesService.create(input);
  }

  @Roles(UserRole.ADMIN)
  @Mutation(() => Movie)
  updateMovie(
    @Args('input') input: UpdateMovieInput,
    @CurrentUser() admin: User,
  ): Promise<Movie> {
    return this.moviesService.update(input, admin);
  }
}
