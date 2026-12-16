import { existsSync } from 'node:fs';
import { Client } from 'pg';

const TEST_DB = 'cinema_test';

// Recreates a separate database, so tests never touch development data.
export default async function globalSetup() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  process.env.JWT_SECRET ??= 'test-secret';

  const client = new Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    database: 'postgres',
  });
  await client.connect();
  await client.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await client.query(`CREATE DATABASE ${TEST_DB}`);
  await client.end();

  process.env.POSTGRES_DB = TEST_DB;
}
