import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { User } from '../user/entities/user.entity';
import { UserService } from '../user/user.service';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UserService,
    private jwtService: JwtService,
  ) {}

  async signIn(
    email: string,
    pass: string,
  ): Promise<{ user: User; token: string }> {
    const { id } = await this.usersService.signIn(email, pass);
    return {
      user: await this.usersService.findOneById(id),
      token: await this.jwtService.signAsync({ sub: id }),
    };
  }
}
