import { readdirSync, readFileSync } from 'node:fs';
import { Client } from 'pg';
import { testUrls } from './urls';

/** Rebuilds the test database from the real migrations. Refuses anything not called "*_test". */
export default async function setup(): Promise<void> {
  const { database } = testUrls;
  if (!new URL(database).pathname.endsWith('_test')) throw new Error('O banco de teste precisa terminar em _test');
  const client = new Client({ connectionString: database });
  await client.connect();
  await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public');
  const folders = readdirSync('prisma/migrations', { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const { name } of folders.sort((a, b) => a.name.localeCompare(b.name))) {
    await client.query(readFileSync(`prisma/migrations/${name}/migration.sql`, 'utf8'));
  }
  await client.end();
}
