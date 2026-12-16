import { MigrationInterface, QueryRunner } from 'typeorm';

export class Bookings1797463989559 implements MigrationInterface {
  name = 'Bookings1797463989559';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."booking_status" AS ENUM('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."cancelled_by" AS ENUM('CUSTOMER', 'CINEMA')`,
    );
    await queryRunner.query(
      `CREATE TABLE "bookings" ("id" SERIAL NOT NULL, "user_id" integer NOT NULL, "show_id" integer NOT NULL, "status" "public"."booking_status" NOT NULL DEFAULT 'PENDING', "cancelled_by" "public"."cancelled_by", "seat_count" smallint NOT NULL, "standard_price" numeric(10,2) NOT NULL, "vip_extra" numeric(10,2) NOT NULL, "total_price" numeric(10,2) NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "confirmed_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "bookings_show_uq" UNIQUE ("id", "show_id"), CONSTRAINT "bookings_cancelled_ck" CHECK ((status = 'CANCELLED') = (cancelled_by IS NOT NULL)), CONSTRAINT "bookings_total_ck" CHECK (total_price > 0), CONSTRAINT "bookings_seat_count_ck" CHECK (seat_count BETWEEN 1 AND 8), CONSTRAINT "PK_bee6805982cc1e248e94ce94957" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "bookings_one_hold_uq" ON "bookings" ("user_id") WHERE status = 'PENDING'`,
    );
    await queryRunner.query(
      `CREATE INDEX "bookings_expiry_idx" ON "bookings" ("expires_at") WHERE status = 'PENDING'`,
    );
    await queryRunner.query(
      `CREATE INDEX "bookings_show_idx" ON "bookings" ("show_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "bookings_user_idx" ON "bookings" ("user_id", "created_at") `,
    );
    await queryRunner.query(
      `ALTER TABLE "show_seats" ADD "booking_id" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "show_seats" ADD "hold_expires_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `CREATE INDEX "show_seats_booking_idx" ON "show_seats" ("booking_id") `,
    );
    await queryRunner.query(`ALTER TABLE "show_seats" ADD CONSTRAINT "show_seats_state_ck" CHECK (CASE status
    WHEN 'AVAILABLE' THEN booking_id IS NULL     AND hold_expires_at IS NULL
    WHEN 'HELD'      THEN booking_id IS NOT NULL AND hold_expires_at IS NOT NULL
    WHEN 'SOLD'      THEN booking_id IS NOT NULL AND hold_expires_at IS NULL
    WHEN 'BLOCKED'   THEN booking_id IS NULL     AND hold_expires_at IS NULL
  END)`);
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD CONSTRAINT "FK_64cd97487c5c42806458ab5520c" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" ADD CONSTRAINT "FK_a3cc9fd502f91b02c0ff8f0973f" FOREIGN KEY ("show_id") REFERENCES "shows"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "show_seats" ADD CONSTRAINT "FK_e3195a0b85395e6face6e07e0aa" FOREIGN KEY ("booking_id", "show_id") REFERENCES "bookings"("id","show_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "show_seats" DROP CONSTRAINT "FK_e3195a0b85395e6face6e07e0aa"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" DROP CONSTRAINT "FK_a3cc9fd502f91b02c0ff8f0973f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bookings" DROP CONSTRAINT "FK_64cd97487c5c42806458ab5520c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "show_seats" DROP CONSTRAINT "show_seats_state_ck"`,
    );
    await queryRunner.query(`DROP INDEX "public"."show_seats_booking_idx"`);
    await queryRunner.query(
      `ALTER TABLE "show_seats" DROP COLUMN "hold_expires_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "show_seats" DROP COLUMN "booking_id"`,
    );
    await queryRunner.query(`DROP INDEX "public"."bookings_user_idx"`);
    await queryRunner.query(`DROP INDEX "public"."bookings_show_idx"`);
    await queryRunner.query(`DROP INDEX "public"."bookings_expiry_idx"`);
    await queryRunner.query(`DROP INDEX "public"."bookings_one_hold_uq"`);
    await queryRunner.query(`DROP TABLE "bookings"`);
    await queryRunner.query(`DROP TYPE "public"."cancelled_by"`);
    await queryRunner.query(`DROP TYPE "public"."booking_status"`);
  }
}
