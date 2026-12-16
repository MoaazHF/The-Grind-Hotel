import { MigrationInterface, QueryRunner } from 'typeorm';

const RENAMES = [
  ['firstName', 'first_name'],
  ['lastName', 'last_name'],
  ['passwordChangedAt', 'password_changed_at'],
  ['phoneNumber', 'phone_number'],
  ['isActive', 'is_active'],
  ['createdAt', 'created_at'],
  ['updatedAt', 'updated_at'],
];

export class CinemaUsers1797461129324 implements MigrationInterface {
  name = 'CinemaUsers1797461129324';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [from, to] of RENAMES) {
      await queryRunner.query(
        `ALTER TABLE users RENAME COLUMN "${from}" TO ${to}`,
      );
    }

    // password_changed_at was saved in the server's local time. Read as UTC it
    // could be in the future, and the guard would reject every new login.
    await queryRunner.query(`
      ALTER TABLE users
        ALTER created_at TYPE timestamptz,
        ALTER updated_at TYPE timestamptz,
        ALTER password_changed_at TYPE timestamptz
          USING LEAST(password_changed_at::timestamptz, now())
    `);

    // Fails, changing nothing, if two accounts differ only by upper/lower case.
    await queryRunner.query(`UPDATE users SET email = lower(email)`);
    await queryRunner.query(`DROP INDEX "IDX_97672ac88f789774dd47f7c8be"`);
    await queryRunner.query(`
      ALTER TABLE users
        DROP COLUMN age,
        ALTER phone_number SET NOT NULL,
        ALTER email TYPE varchar(254),
        ADD CONSTRAINT users_email_lower_ck CHECK (email = lower(email))
    `);

    await queryRunner.query(
      `CREATE TYPE user_role AS ENUM ('USER', 'STAFF', 'ADMIN')`,
    );
    await queryRunner.query(`
      ALTER TABLE users
        ALTER role DROP DEFAULT,
        ALTER role TYPE user_role USING role::text::user_role,
        ALTER role SET DEFAULT 'USER'
    `);
    await queryRunner.query(`DROP TYPE users_role_enum`);
  }

  // Ages are gone, so everyone gets 18. STAFF did not exist, so they become USER.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE users_role_enum AS ENUM ('USER', 'ADMIN')`,
    );
    await queryRunner.query(`
      ALTER TABLE users
        ALTER role DROP DEFAULT,
        ALTER role TYPE users_role_enum
          USING (CASE role WHEN 'ADMIN' THEN 'ADMIN' ELSE 'USER' END)::users_role_enum,
        ALTER role SET DEFAULT 'USER'
    `);
    await queryRunner.query(`DROP TYPE user_role`);

    await queryRunner.query(`
      ALTER TABLE users
        DROP CONSTRAINT users_email_lower_ck,
        ALTER email TYPE varchar,
        ALTER phone_number DROP NOT NULL,
        ADD COLUMN age smallint NOT NULL DEFAULT 18,
        ALTER created_at TYPE timestamp,
        ALTER updated_at TYPE timestamp,
        ALTER password_changed_at TYPE timestamp
    `);
    await queryRunner.query(`ALTER TABLE users ALTER age DROP DEFAULT`);
    await queryRunner.query(
      `CREATE INDEX "IDX_97672ac88f789774dd47f7c8be" ON users (email)`,
    );

    for (const [from, to] of RENAMES) {
      await queryRunner.query(
        `ALTER TABLE users RENAME COLUMN ${to} TO "${from}"`,
      );
    }
  }
}
