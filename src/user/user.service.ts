import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from './entities/user.entity';
import { QueryFailedError, Repository } from 'typeorm';
import { CreateUserInput } from './dto/create-user.input';
import { UpdateUserInput } from './dto/update-user.input';
import * as argon2 from 'argon2';

@Injectable()
export class UserService {
  constructor(@InjectRepository(User) private userRepo: Repository<User>) {}

  async create(createUserInput: CreateUserInput): Promise<User> {
    const user = this.userRepo.create(createUserInput);
    return this.save(user);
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

  async findAll(): Promise<User[]> {
    return this.userRepo.find({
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

  async update(id: number, updateUserInput: UpdateUserInput): Promise<User> {
    const updatedUser = await this.userRepo.preload({
      id,
      ...updateUserInput,
    });
    if (!updatedUser) {
      throw new NotFoundException(`The User With id:${id}`);
    }
    return this.save(updatedUser);
  }

  async remove(id: number): Promise<boolean> {
    const user = await this.findOneById(id);
    await this.userRepo.remove(user);
    return true;
  }

  private async save(user: User): Promise<User> {
    try {
      return await this.userRepo.save(user);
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
