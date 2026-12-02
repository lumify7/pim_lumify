import Image from 'next/image';
import Link from 'next/link';
import { Syne } from 'next/font/google';
import { GROUP_URL } from '@/lib/publicSite';
import './public.css';

const syne = Syne({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--font-syne' });

/** Cabecera y pie de la web pública de Lumify PIM. */
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`lp ${syne.variable}`}>
      <a className="lp-skip" href="#contenido">Saltar al contenido</a>
      <header className="lp-header">
        <div className="lp-wrap lp-header-in">
          <Link href="/" className="lp-brand" aria-label="Lumify PIM, inicio">
            <Image src="/lumify-logo.png" alt="Lumify" width={120} height={30} priority />
            <span className="lp-brand-tag">PIM</span>
          </Link>
          <nav className="lp-nav" aria-label="Principal">
            <Link href="/#funciones">Funciones</Link>
            <Link href="/#compliance">Compliance</Link>
            <Link href="/#canales">Canales</Link>
            <Link href="/precios">Precios</Link>
          </nav>
          <div className="lp-header-cta">
            <Link href="/login" className="lp-btn lp-btn-ghost">Entrar</Link>
            <Link href="/registro" className="lp-btn lp-btn-primary">Probar gratis</Link>
          </div>
        </div>
      </header>

      <main id="contenido">{children}</main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-in">
          <div className="lp-footer-brand">
            <Image src="/lumify-logo.png" alt="Lumify" width={112} height={28} />
            <p>Lumify PIM es un producto de <a href={`${GROUP_URL}/tech`}>Lumify Tech</a>: software PIM para centralizar, enriquecer y publicar la información de producto.</p>
          </div>
          <nav className="lp-footer-col" aria-label="Producto">
            <strong>Producto</strong>
            <Link href="/#funciones">Funciones</Link>
            <Link href="/#compliance">Compliance UE</Link>
            <Link href="/#canales">Canales</Link>
            <Link href="/precios">Precios</Link>
          </nav>
          <nav className="lp-footer-col" aria-label="Cuenta">
            <strong>Cuenta</strong>
            <Link href="/registro">Crear cuenta</Link>
            <Link href="/login">Entrar</Link>
            <a href={`${GROUP_URL}/book`}>Solicitar una demo</a>
          </nav>
          <nav className="lp-footer-col" aria-label="Legal">
            <strong>Legal</strong>
            <a href={`${GROUP_URL}/privacy`}>Privacidad</a>
            <a href={`${GROUP_URL}/terms`}>Condiciones</a>
            <a href={`${GROUP_URL}/cookies`}>Cookies</a>
          </nav>
        </div>
        <div className="lp-wrap lp-footer-legal">© {new Date().getFullYear()} Lumify Group SL</div>
      </footer>
    </div>
  );
}
