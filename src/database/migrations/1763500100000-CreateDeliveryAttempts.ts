import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDeliveryAttempts1763500100000 implements MigrationInterface {
  name = 'CreateDeliveryAttempts1763500100000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "delivery_attempts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "deliveryId" uuid NOT NULL,
        "attemptNumber" integer NOT NULL,
        "succeeded" boolean NOT NULL,
        "statusCode" integer,
        "error" text,
        "durationMs" integer NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_delivery_attempts_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_delivery_attempts_delivery" FOREIGN KEY ("deliveryId") REFERENCES "deliveries"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_delivery_attempts_delivery" ON "delivery_attempts" ("deliveryId", "attemptNumber")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "delivery_attempts"`);
  }
}
