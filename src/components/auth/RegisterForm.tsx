'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { authErrorMessage } from '@/lib/utils';

export function RegisterForm() {
  const router = useRouter();
  // Plan elegido en la página de precios (pim.lumify.es/precios)
  const plan = useSearchParams().get('plan')?.slice(0, 50) ?? '';
  const [fullName, setFullName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim(), company_name: company.trim(), ...(plan ? { selected_plan: plan } : {}) },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
      },
    });
    setLoading(false);
    if (error) {
      setError(authErrorMessage(error.message));
      return;
    }
    if (data.session) {
      await supabase.rpc('touch_last_access');
      router.replace('/dashboard');
      router.refresh();
    } else {
      setSent(true);
    }
  }

  if (sent) {
    return (
      <div>
        <div className="login-hint">
          <div className="hint-dot" />
          <div>
            Te hemos enviado un correo a <strong style={{ color: 'var(--text-primary)' }}>{email}</strong>.
            Ábrelo y confirma tu cuenta para acceder a tu espacio.
          </div>
        </div>
        <div className="login-links"><Link href="/login">← Volver a iniciar sesión</Link></div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="form-group">
        <label className="form-label" htmlFor="reg-name">Nombre y apellidos</label>
        <input className="form-input" id="reg-name" placeholder="Tu nombre" autoComplete="name" required
          value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="reg-company">Empresa</label>
        <input className="form-input" id="reg-company" placeholder="Nombre de tu empresa" autoComplete="organization" required
          value={company} onChange={(e) => setCompany(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="reg-email">Correo electrónico</label>
        <input className="form-input" type="email" id="reg-email" placeholder="tu@empresa.com" autoComplete="email" required
          value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="reg-pass">Contraseña</label>
        <input className="form-input" type="password" id="reg-pass" placeholder="Mínimo 8 caracteres" autoComplete="new-password" required
          value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>

      <button className="btn-login" type="submit" disabled={loading || !fullName || !company || !email || !password}>
        {loading ? 'Creando cuenta…' : 'Crear cuenta'}
      </button>
      {error && <div className="login-error" role="alert">{error}</div>}

      <div className="login-links">
        <span style={{ color: 'var(--text-muted)' }}>¿Ya tienes cuenta?</span>
        <Link href="/login">Iniciar sesión</Link>
      </div>
    </form>
  );
}
