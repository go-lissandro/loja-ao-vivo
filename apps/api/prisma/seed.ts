import { loadEnv } from '../src/platform/env';
import { PrismaService } from '../src/platform/prisma.service';
import { seed } from './seed-data';

async function main(): Promise<void> {
  const env = loadEnv();
  if (env.NODE_ENV === 'production') throw new Error('O seed cria usuários de demonstração. Não rode em produção.');
  const prisma = new PrismaService(env);
  await seed(prisma);
  await prisma.$disconnect();
}

void main();
