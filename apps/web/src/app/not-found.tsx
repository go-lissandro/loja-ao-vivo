import Link from 'next/link';

export default function NotFound() {
  return <div className="wrap narrow stack"><h1>Não encontramos esta página</h1><p>O endereço pode ter mudado.</p><div><Link className="button" href="/">Ver os chás</Link></div></div>;
}
