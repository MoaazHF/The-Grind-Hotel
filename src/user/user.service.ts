import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { QueryFailedError, Repository } from 'typeorm';
import { CreateUserInput } from './dto/create-user.input';
import { UpdateProfileInput } from './dto/update-profile.input';
import { pageOptions } from '../common/page';
import * as argon2 from 'argon2';

@Injectable()
export class UserService {
  constructor(@InjectRepository(User) private userRepo: Repository<User>) {}

  async create(createUserInput: CreateUserInput): Promise<User> {
    const user = this.userRepo.create({
      ...createUserInput,
      password: await argon2.hash(createUserInput.password),
    });
    return this.rejectTakenEmail(this.userRepo.save(user));
  }

  async signIn(email: string, pass: string): Promise<User> {
    const user = await this.userRepo.findOne({
      where: { email },
      select: [
        'id',
        'password',
        'email',
        'firstName',
        'lastName',
        'role',
        'isActive',
      ],
    });

    if (!user?.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await argon2.verify(user.password, pass);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return user;
  }

  async findAll(page: number): Promise<User[]> {
    return this.userRepo.find({
      ...pageOptions(page),
      order: {
        id: 'ASC',
      },
    });
  }

  async findOneByEmail(email: string): Promise<User> {
    const found = await this.userRepo.findOne({
      where: { email: email.toLowerCase() },
    });
    if (!found) {
      throw new NotFoundException(`The user With email:${email} Not found`);
    }
    return found;
  }
  async findOneById(id: number): Promise<User> {
    const found = await this.userRepo.findOne({ where: { id: id } });
    if (!found) {
      throw new NotFoundException(`The User With email: ${id}`);
    }
    return found;
  }

  findActiveById(id: number): Promise<User | null> {
    return this.userRepo.findOneBy({ id, isActive: true });
  }

  async updateProfile(
    user: User,
    { currentPassword, ...changes }: UpdateProfileInput,
  ): Promise<User> {
    const newEmail = changes.email && changes.email !== user.email;
    if (newEmail || changes.password) {
      await this.checkPassword(user.id, currentPassword);
    }
    return this.update(user.id, changes);
  }

  // Otherwise anyone at an unlocked laptop could take over the account
  private async checkPassword(id: number, password?: string): Promise<void> {
    const { password: hash } = await this.userRepo.findOneOrFail({
      where: { id },
      select: ['id', 'password'],
    });
    if (!password || !(await argon2.verify(hash, password))) {
      throw new BadRequestException(
        'Your current password is missing or wrong',
      );
    }
  }

  async update(id: number, input: Partial<User>): Promise<User> {
    const changes: Partial<User> = { ...input };
    if (changes.password) {
      changes.password = await argon2.hash(changes.password);
      changes.passwordChangedAt = new Date();
    }
    // update() writes only these columns. save() could also write back an old
    // role or isActive that an admin has just changed.
    await this.rejectTakenEmail(this.userRepo.update(id, changes));

    const user = await this.userRepo.findOneBy({ id });
    if (!user) {
      throw new NotFoundException(`User ${id} not found`);
    }
    return user;
  }

  async updateAsAdmin(
    admin: User,
    userId: number,
    changes: Pick<Partial<User>, 'role' | 'isActive'>,
  ): Promise<User> {
    // Otherwise the last admin could lock everyone out by mistake
    if (userId === admin.id) {
      throw new ForbiddenException(
        'You cannot change your own role or disable yourself',
      );
    }
    return this.update(userId, changes);
  }

  private async rejectTakenEmail<T>(write: Promise<T>): Promise<T> {
    try {
      return await write;
    } catch (error) {
      const UNIQUE_VIOLATION = '23505';
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        throw new ConflictException('This email is already registered');
      }
      throw error;
    }
  }
}
