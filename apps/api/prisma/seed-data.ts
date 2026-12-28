import type { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/auth/password';

const products = [
  ['camomila-do-campo', 'Camomila do Campo', 'Flores inteiras, sabor de mel. Para o fim do dia.', 3890, 40, '#f2b705'],
  ['hibisco-da-serra', 'Hibisco da Serra', 'Ácido e vermelho. Fica ótimo gelado.', 3490, 60, '#c2183c'],
  ['mate-tostado', 'Mate Tostado', 'Folha tostada em lenha, encorpado, com cafeína.', 2990, 80, '#7a3b12'],
  ['capim-limao', 'Capim-Limão', 'Fresco e cítrico. Direto da horta.', 2790, 50, '#8dae10'],
  ['preto-com-laranja', 'Preto com Laranja', 'Chá preto com casca de laranja desidratada.', 4290, 25, '#e8590c'],
  ['menta-e-boldo', 'Menta e Boldo', 'Para depois do almoço de domingo.', 2590, 3, '#0b7a5c'],
] as const;

/** Demonstration users. The passwords are public on purpose: never use this seed in production. */
export async function seed(prisma: PrismaClient): Promise<void> {
  const people = [
    { email: 'ana@loja.test', name: 'Ana', role: 'CUSTOMER' as const },
    { email: 'bia@loja.test', name: 'Bia', role: 'CUSTOMER' as const },
    { email: 'equipe@loja.test', name: 'Equipe', role: 'ADMIN' as const },
  ];
  const passwordHash = await hashPassword('demo1234');
  for (const person of people) {
    await prisma.user.upsert({ where: { email: person.email }, update: {}, create: { ...person, passwordHash } });
  }
  for (const [position, [slug, name, description, priceCents, stock, tone]] of products.entries()) {
    const data = { name, description, priceCents, stock, tone, position };
    await prisma.product.upsert({ where: { slug }, update: data, create: { slug, ...data } });
  }
}
