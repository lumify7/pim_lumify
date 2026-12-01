'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useToast } from '@/hooks/useToast';
import { authErrorMessage } from '@/lib/utils';

/** Datos propios: nombre y contraseña. Disponible para cualquier usuario. */
export function ProfileForm() {
  const user = useCurrentUser();
  const toast = useToast();
  const router = useRouter();
  const [name, setName] = useState(user.fullName ?? '');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState<'name' | 'pass' | null>(null);

  async function saveName() {
    setBusy('name');
    const { error } = await createClient().rpc('update_my_profile', { p_full_name: name });
    setBusy(null);
    if (error) return toast('No se ha podido guardar', error.message, 'error');
    toast('Perfil actualizado', name.trim());
    router.refresh();
  }

  async function savePassword() {
    if (password.length < 8) return toast('Contraseña demasiado corta', 'Usa al menos 8 caracteres.', 'error');
    if (password !== password2) return toast('Las contraseñas no coinciden', '', 'error');
    setBusy('pass');
    const { error } = await createClient().auth.updateUser({ password, data: { must_change_password: false } });
    setBusy(null);
    if (error) return toast('No se ha podido cambiar', authErrorMessage(error.message), 'error');
    setPassword('');
    setPassword2('');
    toast('Contraseña cambiada', 'La próxima vez entra con la nueva contraseña.');
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
      <div className="panel">
        <div className="panel-title">Mis datos</div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="pf-name">Nombre</label>
          <input className="mf-input" id="pf-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="view-row" style={{ marginTop: 10 }}><span className="view-label">Email</span><span className="view-val">{user.email}</span></div>
        <div className="view-row"><span className="view-label">Rol</span><span className="view-val">{user.role.name}</span></div>
        <div className="view-row"><span className="view-label">Empresa</span><span className="view-val">{user.organization.name}</span></div>
        <button className="btn-primary" style={{ marginTop: 12 }} disabled={busy === 'name' || !name.trim() || name.trim() === (user.fullName ?? '')} onClick={saveName}>
          {busy === 'name' ? 'Guardando…' : 'Guardar nombre'}
        </button>
      </div>
      <div className="panel">
        <div className="panel-title">Cambiar contraseña</div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="pf-pass">Nueva contraseña</label>
          <input className="mf-input" id="pf-pass" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="mf-group" style={{ marginTop: 10 }}>
          <label className="mf-label" htmlFor="pf-pass2">Repite la contraseña</label>
          <input className="mf-input" id="pf-pass2" type="password" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} />
        </div>
        <span className="mf-hint">Mínimo 8 caracteres.</span>
        <div>
          <button className="btn-primary" style={{ marginTop: 12 }} disabled={busy === 'pass' || !password} onClick={savePassword}>
            {busy === 'pass' ? 'Cambiando…' : 'Cambiar contraseña'}
          </button>
        </div>
      </div>
    </div>
  );
}
