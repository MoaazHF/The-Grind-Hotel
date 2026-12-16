import { MigrationInterface, QueryRunner } from 'typeorm';

export class RemoveHotel1797460223564 implements MigrationInterface {
  name = 'RemoveHotel1797460223564';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "bookings"`);
    await queryRunner.query(`DROP TABLE "rooms"`);
    await queryRunner.query(`DROP TYPE "public"."bookings_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."rooms_roomtype_enum"`);
  }

  // Brings back the empty tables. Their rows are gone.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."rooms_roomtype_enum" AS ENUM('STANDARD', 'DELUXE', 'SUITE', 'PENTHOUSE')`,
    );
    await queryRunner.query(
      `CREATE TABLE "rooms" ("id" SERIAL NOT NULL, "name" character varying(100) NOT NULL, "description" text NOT NULL, "images" text array NOT NULL DEFAULT '{}', "pricePerNight" numeric(10,2) NOT NULL, "capacity" smallint NOT NULL, "roomType" "public"."rooms_roomtype_enum" NOT NULL DEFAULT 'STANDARD', "isAvailable" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_0368a2d7c215f2d0458a54933f2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."bookings_status_enum" AS ENUM('PENDING', 'CONFIRMED', 'CANCELED', 'COMPLETED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "bookings" ("id" SERIAL NOT NULL, "startDate" date NOT NULL, "endDate" date NOT NULL, "totalPrice" numeric(10,2) NOT NULL, "numberOfGuests" smallint NOT NULL, "status" "public"."bookings_status_enum" NOT NULL DEFAULT 'PENDING', "userId" integer NOT NULL, "roomId" integer NOT NULL, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_bee6805982cc1e248e94ce94957" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_38a69a58a323647f2e75eb994d" ON "bookings" ("userId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_facaf57a54fa2d9ae35066a259" ON "bookings" ("roomId", "startDate", "endDate") `,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD CONSTRAINT "FK_38a69a58a323647f2e75eb994de" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD CONSTRAINT "FK_0172b36e4e054d6ebb819d58efb" FOREIGN KEY ("roomId") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }
}
