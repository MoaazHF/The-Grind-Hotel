import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Roles } from '../auth/auth.decorators';
import { UserRole } from '../user/user.enum';
import { CreateHallInput } from './dto/create-hall.input';
import { Hall } from './hall.entity';
import { HallsService } from './halls.service';

@Roles(UserRole.ADMIN)
@Resolver(() => Hall)
export class HallsResolver {
  constructor(private readonly hallsService: HallsService) {}

  @Query(() => [Hall], { name: 'halls' })
  halls(): Promise<Hall[]> {
    return this.hallsService.findAll();
  }

  @Mutation(() => Hall)
  createHall(@Args('input') input: CreateHallInput): Promise<Hall> {
    return this.hallsService.create(input);
  }
}
