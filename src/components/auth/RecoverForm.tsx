'use client';

import Link from 'next/link';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { authErrorMessage } from '@/lib/utils';

export function RecoverForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/restablecer`,
    });
    setLoading(false);
    if (error) setError(authErrorMessage(error.message));
    else setSent(true);
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="form-group">
        <label className="form-label" htmlFor="rec-email">Correo electrónico</label>
        <input className="form-input" type="email" id="rec-email" placeholder="tu@empresa.com" autoComplete="email" required
          value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <button className="btn-login" type="submit" disabled={loading || !email || sent}>
        {loading ? 'Enviando…' : 'Enviar enlace'}
      </button>
      {error && <div className="login-error" role="alert">{error}</div>}
      {sent && <div className="login-success">Si existe una cuenta con ese correo, recibirás un enlace para restablecer la contraseña.</div>}
      <div className="login-links"><Link href="/login">← Volver a iniciar sesión</Link></div>
    </form>
  );
}
