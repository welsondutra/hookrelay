import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPreviousEndpointSecret1763600000000 implements MigrationInterface {
  name = 'AddPreviousEndpointSecret1763600000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "endpoints" ADD "previousSecret" text`);
    await queryRunner.query(`ALTER TABLE "endpoints" ADD "previousSecretExpiresAt" timestamptz`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "endpoints" DROP COLUMN "previousSecretExpiresAt"`);
    await queryRunner.query(`ALTER TABLE "endpoints" DROP COLUMN "previousSecret"`);
  }
}
