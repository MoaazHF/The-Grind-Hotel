import { MigrationInterface, QueryRunner } from 'typeorm';

export class Halls1797463127020 implements MigrationInterface {
  name = 'Halls1797463127020';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "halls" ("id" SERIAL NOT NULL, "name" character varying(50) NOT NULL, "cleaning_min" smallint NOT NULL DEFAULT '20', CONSTRAINT "halls_name_uq" UNIQUE ("name"), CONSTRAINT "halls_cleaning_ck" CHECK (cleaning_min >= 0), CONSTRAINT "PK_4665c2f3b1e718e12b06278bae8" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."seat_type" AS ENUM('STANDARD', 'VIP', 'WHEELCHAIR')`,
    );
    await queryRunner.query(
      `CREATE TABLE "seats" ("id" SERIAL NOT NULL, "hall_id" integer NOT NULL, "row_label" character varying(2) NOT NULL, "seat_number" smallint NOT NULL, "type" "public"."seat_type" NOT NULL DEFAULT 'STANDARD', CONSTRAINT "seats_place_uq" UNIQUE ("hall_id", "row_label", "seat_number"), CONSTRAINT "seats_number_ck" CHECK (seat_number > 0), CONSTRAINT "PK_3fbc74bb4638600c506dcb777a7" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "seats" ADD CONSTRAINT "FK_c9d085d571f1bca57c9ed4ec97b" FOREIGN KEY ("hall_id") REFERENCES "halls"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "seats" DROP CONSTRAINT "FK_c9d085d571f1bca57c9ed4ec97b"`,
    );
    await queryRunner.query(`DROP TABLE "seats"`);
    await queryRunner.query(`DROP TYPE "public"."seat_type"`);
    await queryRunner.query(`DROP TABLE "halls"`);
  }
}
