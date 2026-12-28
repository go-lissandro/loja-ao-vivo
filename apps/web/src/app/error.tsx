'use client';

export default function ErrorPage({ reset }: Readonly<{ reset: () => void }>) {
  return <div className="wrap narrow stack"><h1>A loja tropeçou</h1><p>Já registramos o erro. Seus pedidos estão guardados.</p><div><button onClick={reset}>Tentar de novo</button></div></div>;
}
