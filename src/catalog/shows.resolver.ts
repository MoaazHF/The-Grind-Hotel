import { Args, Int, Mutation, Resolver } from '@nestjs/graphql';
import { Roles } from '../auth/auth.decorators';
import { UserRole } from '../user/user.enum';
import { CreateShowInput, UpdateShowInput } from './dto/show.input';
import { Show } from './show.entity';
import { ShowsService } from './shows.service';

@Resolver(() => Show)
export class ShowsResolver {
  constructor(private readonly showsService: ShowsService) {}

  @Roles(UserRole.ADMIN)
  @Mutation(() => Show)
  createShow(@Args('input') input: CreateShowInput): Promise<Show> {
    return this.showsService.create(input);
  }

  @Roles(UserRole.ADMIN)
  @Mutation(() => Show)
  updateShow(@Args('input') input: UpdateShowInput): Promise<Show> {
    return this.showsService.update(input);
  }

  @Roles(UserRole.ADMIN)
  @Mutation(() => Show)
  publishShow(@Args('id', { type: () => Int }) id: number): Promise<Show> {
    return this.showsService.publish(id);
  }
}
