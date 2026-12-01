'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { authErrorMessage } from '@/lib/utils';

export function ResetPasswordForm() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.');
    if (password !== confirm) return setError('Las contraseñas no coinciden.');
    setLoading(true);
    const { error } = await createClient().auth.updateUser({ password, data: { must_change_password: false } });
    setLoading(false);
    if (error) return setError(authErrorMessage(error.message));
    router.replace('/dashboard');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="form-group">
        <label className="form-label" htmlFor="new-pass">Nueva contraseña</label>
        <input className="form-input" type="password" id="new-pass" placeholder="Mínimo 8 caracteres" autoComplete="new-password"
          value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="new-pass2">Repite la contraseña</label>
        <input className="form-input" type="password" id="new-pass2" placeholder="••••••••" autoComplete="new-password"
          value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      <button className="btn-login" type="submit" disabled={loading || !password || !confirm}>
        {loading ? 'Guardando…' : 'Guardar contraseña'}
      </button>
      {error && <div className="login-error" role="alert">{error}</div>}
    </form>
  );
}
