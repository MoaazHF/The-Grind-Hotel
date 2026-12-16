import { MigrationInterface, QueryRunner } from 'typeorm';

export class Shows1797463265975 implements MigrationInterface {
  name = 'Shows1797463265975';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Lets shows_no_overlap compare hall_id inside a gist index
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS btree_gist`);
    await queryRunner.query(
      `CREATE TYPE "public"."show_status" AS ENUM('DRAFT', 'SCHEDULED', 'CANCELLED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "shows" ("id" SERIAL NOT NULL, "movie_id" integer NOT NULL, "hall_id" integer NOT NULL, "starts_at" TIMESTAMP WITH TIME ZONE NOT NULL, "ads_min" smallint NOT NULL DEFAULT '20', "hall_free_at" TIMESTAMP WITH TIME ZONE NOT NULL, "standard_price" numeric(10,2) NOT NULL, "vip_extra" numeric(10,2) NOT NULL DEFAULT '0', "status" "public"."show_status" NOT NULL DEFAULT 'DRAFT', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "shows_time_ck" CHECK (hall_free_at > starts_at), CONSTRAINT "shows_vip_extra_ck" CHECK (vip_extra >= 0), CONSTRAINT "shows_price_ck" CHECK (standard_price > 0), CONSTRAINT "shows_ads_ck" CHECK (ads_min >= 0), CONSTRAINT "shows_no_overlap" EXCLUDE USING gist (hall_id WITH =, tstzrange(starts_at, hall_free_at) WITH &&) WHERE (status <> 'CANCELLED'), CONSTRAINT "PK_db2b12161dbc5081c4f50025669" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "shows_movie_idx" ON "shows" ("movie_id", "starts_at") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."seat_status" AS ENUM('AVAILABLE', 'HELD', 'SOLD', 'BLOCKED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "show_seats" ("show_id" integer NOT NULL, "seat_id" integer NOT NULL, "status" "public"."seat_status" NOT NULL DEFAULT 'AVAILABLE', CONSTRAINT "PK_5192dfcffc4b3fc85cf2023e90a" PRIMARY KEY ("show_id", "seat_id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "shows" ADD CONSTRAINT "FK_3156edf47a4e87e70c962ec5e8c" FOREIGN KEY ("movie_id") REFERENCES "movies"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "shows" ADD CONSTRAINT "FK_8302a60057148401baf30730c5c" FOREIGN KEY ("hall_id") REFERENCES "halls"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "show_seats" ADD CONSTRAINT "FK_35e037aba2021dee201e247939e" FOREIGN KEY ("show_id") REFERENCES "shows"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "show_seats" ADD CONSTRAINT "FK_f6c97e4aa38db29e09bf360bf88" FOREIGN KEY ("seat_id") REFERENCES "seats"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "show_seats" DROP CONSTRAINT "FK_f6c97e4aa38db29e09bf360bf88"`,
    );
    await queryRunner.query(
      `ALTER TABLE "show_seats" DROP CONSTRAINT "FK_35e037aba2021dee201e247939e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "shows" DROP CONSTRAINT "FK_8302a60057148401baf30730c5c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "shows" DROP CONSTRAINT "FK_3156edf47a4e87e70c962ec5e8c"`,
    );
    await queryRunner.query(`DROP TABLE "show_seats"`);
    await queryRunner.query(`DROP TYPE "public"."seat_status"`);
    await queryRunner.query(`DROP INDEX "public"."shows_movie_idx"`);
    await queryRunner.query(`DROP TABLE "shows"`);
    await queryRunner.query(`DROP TYPE "public"."show_status"`);
    await queryRunner.query(`DROP EXTENSION IF EXISTS btree_gist`);
  }
}
