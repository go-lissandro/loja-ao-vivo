import '@fontsource-variable/gabarito';
import './globals.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Header } from '@/components/header';
import { currentSession } from '@/lib/server-api';

export const metadata: Metadata = {
  title: { default: 'Infusa, chás ao vivo', template: '%s | Infusa' },
  description: 'Loja fictícia de chás, feita para aguentar o pico de uma live.',
};

export default async function Layout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>
        <Header session={await currentSession()} />
        <main>{children}</main>
        <footer>
          Loja fictícia, feita para estudo. Nada aqui é cobrado nem enviado.
        </footer>
      </body>
    </html>
  );
}
