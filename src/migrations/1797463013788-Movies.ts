import { MigrationInterface, QueryRunner } from 'typeorm';

export class Movies1797463013788 implements MigrationInterface {
  name = 'Movies1797463013788';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."age_rating" AS ENUM('G', 'PG', '12', '16', '18')`,
    );
    await queryRunner.query(
      `CREATE TABLE "movies" ("id" SERIAL NOT NULL, "title" character varying(150) NOT NULL, "description" text NOT NULL, "genre" character varying(50) NOT NULL, "duration_min" smallint NOT NULL, "age_rating" "public"."age_rating" NOT NULL, "poster_url" text, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "movies_duration_ck" CHECK (duration_min > 0), CONSTRAINT "PK_c5b2c134e871bfd1c2fe7cc3705" PRIMARY KEY ("id"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "movies"`);
    await queryRunner.query(`DROP TYPE "public"."age_rating"`);
  }
}
