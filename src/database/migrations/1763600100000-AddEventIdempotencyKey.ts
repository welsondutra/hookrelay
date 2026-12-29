import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEventIdempotencyKey1763600100000 implements MigrationInterface {
  name = 'AddEventIdempotencyKey1763600100000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "events" ADD "idempotencyKey" varchar(200)`);
    // NULLs do not collide in a unique index, so events sent without a key are unaffected.
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_events_idempotency_key" ON "events" ("idempotencyKey")`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_events_idempotency_key"`);
    await queryRunner.query(`ALTER TABLE "events" DROP COLUMN "idempotencyKey"`);
  }
}
