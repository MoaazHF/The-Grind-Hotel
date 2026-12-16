import { ObjectType, Field, Int } from '@nestjs/graphql';
import { UserRole } from '../user.enum';
import {
  BeforeInsert,
  BeforeUpdate,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import * as argon2 from 'argon2';
import { Exclude } from 'class-transformer';
import { IsStrongPassword } from 'class-validator';

@Entity('users')
@Check('users_email_lower_ck', 'email = lower(email)')
@ObjectType()
export class User {
  @PrimaryGeneratedColumn()
  @Field(() => Int)
  id: number;

  @Column({ length: 50 })
  @Field()
  firstName: string;

  @Column({ length: 50 })
  @Field()
  lastName: string;

  @Field({ nullable: true })
  fullName?: string;

  @Column({ unique: true, length: 254 })
  @Field()
  email: string;

  @Column({ select: false })
  @IsStrongPassword()
  password: string;

  @BeforeInsert()
  @BeforeUpdate()
  async hashingPassword() {
    if (this.password && !this.password.startsWith('$argon2')) {
      this.password = await argon2.hash(this.password);
      this.passwordChangedAt = new Date();
    }
  }

  @Column({ type: 'timestamptz', nullable: true }) // 🔒 AuthGuard rejects cookies issued before this
  passwordChangedAt?: Date;

  @Column({
    type: 'enum',
    enum: UserRole,
    enumName: 'user_role',
    default: UserRole.USER,
  })
  @Field(() => UserRole)
  role: UserRole;

  @Column({ length: 15 })
  @Field()
  phoneNumber: string;

  @Column({ default: true }) // 🔒 for soft disabling accounts without deletion
  @Field()
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  @Field()
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' }) // 🔥 always know when the record last changed
  @Field()
  updatedAt: Date;
}
