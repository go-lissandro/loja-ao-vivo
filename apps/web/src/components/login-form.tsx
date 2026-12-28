'use client';
import { useRouter } from 'next/navigation';
import { type SubmitEvent, useState } from 'react';
import { send } from '@/lib/client-api';

export function LoginForm({ back }: Readonly<{ back: string }>) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setSending(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      await send('/session', { method: 'POST', body: { email: form.get('email'), password: form.get('password') } });
      router.push(back);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo falhou. Tente de novo.');
      setSending(false);
    }
  }

  return (
    <form className="stack" method="post" onSubmit={submit}>
      <label>E-mail<input name="email" type="email" autoComplete="username" required /></label>
      <label>Senha<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p role="alert" className="notice">{error}</p>}
      <div><button disabled={sending}>Entrar</button></div>
      <p className="demo">Contas de demonstração: ana@loja.test, bia@loja.test e equipe@loja.test. A senha das três é demo1234.</p>
    </form>
  );
}
