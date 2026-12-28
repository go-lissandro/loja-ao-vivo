import 'reflect-metadata';
import { createApp } from './create-app';
import { ENV, type Env } from './platform/env';

async function main(): Promise<void> {
  const app = await createApp();
  await app.listen(app.get<Env>(ENV).PORT);
}

void main();
