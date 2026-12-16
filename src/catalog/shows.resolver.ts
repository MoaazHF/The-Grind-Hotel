import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CurrentUser, Public, Roles } from '../auth/auth.decorators';
import { User } from '../user/entities/user.entity';
import { UserRole } from '../user/user.enum';
import { CreateShowInput, UpdateShowInput } from './dto/show.input';
import { SeatState } from './seat-state';
import { Show } from './show.entity';
import { ShowsService } from './shows.service';

@Resolver(() => Show)
export class ShowsResolver {
  constructor(private readonly showsService: ShowsService) {}

  @Public()
  @Query(() => Show, { name: 'show' })
  show(
    @Args('id', { type: () => Int }) id: number,
    @CurrentUser() viewer?: User,
  ): Promise<Show> {
    return this.showsService.findOne(id, viewer);
  }

  // Not a field of Show: one request could then load the seats of every show
  @Public()
  @Query(() => [SeatState], { name: 'seatMap' })
  seatMap(
    @Args('showId', { type: () => Int }) showId: number,
    @CurrentUser() viewer?: User,
  ): Promise<SeatState[]> {
    return this.showsService.seatMap(showId, viewer);
  }

  @Roles(UserRole.ADMIN)
  @Mutation(() => Show)
  createShow(
    @Args('input') input: CreateShowInput,
    @CurrentUser() admin: User,
  ): Promise<Show> {
    return this.showsService.create(input, admin);
  }

  @Roles(UserRole.ADMIN)
  @Mutation(() => Show)
  updateShow(
    @Args('input') input: UpdateShowInput,
    @CurrentUser() admin: User,
  ): Promise<Show> {
    return this.showsService.update(input, admin);
  }

  @Roles(UserRole.ADMIN)
  @Mutation(() => Show)
  publishShow(
    @Args('id', { type: () => Int }) id: number,
    @CurrentUser() admin: User,
  ): Promise<Show> {
    return this.showsService.publish(id, admin);
  }
}
