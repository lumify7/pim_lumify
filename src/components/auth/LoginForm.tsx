'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { authErrorMessage } from '@/lib/utils';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(params.get('error'));
  const [loading, setLoading] = useState(false);

  // Si una invitación por email aterriza aquí (URL de redirección no permitida en
  // Supabase), se reenvía a /auth/confirm conservando la sesión del fragmento.
  useEffect(() => {
    if (window.location.hash.includes('access_token=') || window.location.hash.includes('error_description=')) {
      window.location.replace(`/auth/confirm${window.location.hash}`);
    }
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setError(authErrorMessage(error.message));
      setLoading(false);
      return;
    }
    await supabase.rpc('touch_last_access');
    const next = params.get('next');
    router.replace(next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="form-group">
        <label className="form-label" htmlFor="login-email">Correo electrónico</label>
        <input className="form-input" type="email" id="login-email" placeholder="tu@empresa.com"
          autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="login-pass">Contraseña</label>
        <input className="form-input" type="password" id="login-pass" placeholder="••••••••"
          autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>

      <button className="btn-login" type="submit" disabled={loading || !email || !password}>
        {loading ? 'Iniciando sesión…' : 'Iniciar sesión'}
      </button>
      {error && <div className="login-error" role="alert">{error}</div>}

      <div className="login-links">
        <Link href="/recuperar">¿Has olvidado tu contraseña?</Link>
        <Link href="/registro">Crear cuenta</Link>
      </div>
    </form>
  );
}
