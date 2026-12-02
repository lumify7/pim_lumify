import Link from 'next/link';

/** Pantalla de acceso con los orbes y la tarjeta de la maqueta. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="login-screen fixed inset-0 z-[1000] flex items-center justify-center overflow-y-auto bg-base px-4 py-8">
      <div className="login-bg">
        <div className="login-orb orb-1" />
        <div className="login-orb orb-2" />
        <div className="login-orb orb-3" />
      </div>
      <div className="login-card max-w-full">
        <Link href="/" className="login-logo" style={{ textDecoration: 'none', color: 'inherit' }} aria-label="Lumify PIM, ir a la portada">
          <div className="logo-mark">L</div>
          <div className="logo-text">
            Lumify PIM
            <span>Product Information Management</span>
          </div>
        </Link>
        <div className="login-title">{title}</div>
        <div className="login-sub">{subtitle}</div>
        {children}
      </div>
    </div>
  );
}
