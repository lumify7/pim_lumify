'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/hooks/useToast';
import type { InviteMethod, InviteResult, Role } from '@/hooks/useUsers';
import { MODULES } from '@/lib/modules';
import type { AccessLevel, Permissions } from '@/lib/permissions';
import { cn } from '@/lib/utils';

const LEVELS: { value: AccessLevel; label: string }[] = [
  { value: 'none', label: 'Sin acceso' },
  { value: 'read', label: 'Lectura' },
  { value: 'write', label: 'Escritura' },
];

/** Resumen corto de permisos: «8 módulos · 5 con edición». */
export function permissionSummary(p: Permissions) {
  const vals = MODULES.map((m) => p[m.id] ?? (m.id === 'dashboard' ? 'read' : 'none'));
  const read = vals.filter((v) => v !== 'none').length;
  const write = vals.filter((v) => v === 'write').length;
  return `${read} módulos · ${write} con edición`;
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Contraseña temporal: se muestra una sola vez. */
export function PasswordBox({ email, password }: { email: string; password: string }) {
  const toast = useToast();
  return (
    <div style={{ padding: '10px 12px', borderRadius: 8, background: 'rgba(245,158,11,.08)', border: '1px solid rgba(245,158,11,.3)', marginTop: 12 }}>
      <div style={{ fontSize: 12, color: 'var(--warning)', marginBottom: 8 }}>⚠ Cópiala ahora: no se volverá a mostrar.</div>
      <div className="view-row"><span className="view-label">Acceso</span><span className="view-val">{typeof window !== 'undefined' ? `${window.location.origin}/login` : '/login'}</span></div>
      <div className="view-row"><span className="view-label">Email</span><span className="view-val">{email}</span></div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
        <code style={{ flex: 1, fontFamily: 'var(--font-dm-mono)', fontSize: 15, letterSpacing: 1 }}>{password}</code>
        <button className="mini-btn" onClick={async () => toast(await copy(password) ? 'Contraseña copiada' : 'Cópiala manualmente', '')}>Copiar</button>
      </div>
      <div className="mf-hint" style={{ marginTop: 6 }}>Al entrar por primera vez se le pedirá que elija su propia contraseña. Envíale el email y la contraseña por canales distintos si es posible.</div>
    </div>
  );
}

/** Enlace de invitación/acceso para compartir a mano. */
export function LinkBox({ link }: { link: string }) {
  const toast = useToast();
  return (
    <div style={{ padding: '10px 12px', borderRadius: 8, background: 'rgba(16,185,129,.08)', border: '1px solid rgba(16,185,129,.3)', marginTop: 12 }}>
      <div style={{ fontSize: 12, color: 'var(--success)', marginBottom: 6 }}>Enlace listo. Envíalo por el medio que prefieras (email, Slack, WhatsApp…).</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <code style={{ flex: 1, fontFamily: 'var(--font-dm-mono)', fontSize: 10, wordBreak: 'break-all', maxHeight: 60, overflow: 'auto' }}>{link}</code>
        <button className="mini-btn" onClick={async () => toast(await copy(link) ? 'Enlace copiado' : 'Cópialo manualmente', '')}>Copiar</button>
      </div>
      <div className="mf-hint" style={{ marginTop: 6 }}>Es de un solo uso y caduca según la caducidad de enlaces de email configurada en Supabase. Si caduca, usa «Reenviar».</div>
    </div>
  );
}

export function InviteModal({
  open, roles, onClose, onInvite,
}: {
  open: boolean;
  roles: Role[];
  onClose: () => void;
  onInvite: (input: { email: string; full_name: string; role_id: string; method: InviteMethod }) => Promise<InviteResult>;
}) {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [roleId, setRoleId] = useState('');
  const [method, setMethod] = useState<InviteMethod>('link');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<InviteResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setEmail('');
    setName('');
    setRoleId(roles.find((r) => r.name === 'MARKETING')?.id ?? roles[0]?.id ?? '');
    setMethod('link');
    setError(null);
    setResult(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return setError('Introduce un email válido.');
    if (!roleId) return setError('Elige un rol.');
    setBusy(true);
    setError(null);
    const res = await onInvite({ email: email.trim(), full_name: name.trim(), role_id: roleId, method });
    setBusy(false);
    if (!res.ok) return setError(res.error ?? 'No se ha podido invitar');
    setResult(res);
  }

  const role = roles.find((r) => r.id === roleId);
  return (
    <Modal open={open} onClose={() => !busy && onClose()} width={560} title="Invitar usuario"
      subtitle="La persona elegirá su contraseña al entrar por primera vez"
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          {result ? <button className="btn-primary" onClick={onClose}>Hecho</button> : (
            <>
              <button className="btn-secondary" onClick={onClose} disabled={busy}>Cancelar</button>
              <button className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Creando…' : method === 'email' ? '✉ Enviar invitación' : method === 'password' ? '🔑 Crear acceso' : '🔗 Crear enlace'}</button>
            </>
          )}
        </>
      }>
      {result ? (
        result.sent ? (
          <div style={{ fontSize: 13 }}>✓ Invitación enviada a <strong>{email}</strong>. Aparecerá como «Invitación pendiente» hasta que entre.</div>
        ) : result.password ? <PasswordBox email={email.trim().toLowerCase()} password={result.password} /> : <LinkBox link={result.link!} />
      ) : (
        <>
          <div className="modal-grid-2">
            <div className="mf-group">
              <label className="mf-label" htmlFor="inv-email">Email *</label>
              <input className="mf-input" id="inv-email" type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nombre@empresa.com" />
            </div>
            <div className="mf-group">
              <label className="mf-label" htmlFor="inv-name">Nombre</label>
              <input className="mf-input" id="inv-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre y apellidos" />
            </div>
          </div>
          <div className="mf-group" style={{ marginTop: 12 }}>
            <label className="mf-label" htmlFor="inv-role">Rol *</label>
            <select className="mf-select" id="inv-role" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}{r.is_system ? '' : ' (personalizado)'}</option>)}
            </select>
            {role && <span className="mf-hint">{role.description ? `${role.description} · ` : ''}{permissionSummary(role.permissions)}</span>}
          </div>
          <div className="modal-section-title">Cómo enviar la invitación</div>
          <div className="ie-cat-grid">
            <div role="button" tabIndex={0} className={cn('ie-cat-card', method === 'link' && 'selected')} onClick={() => setMethod('link')} onKeyDown={(e) => e.key === 'Enter' && setMethod('link')}>
              <div className="ie-cat-card-name">🔗 Copiar enlace</div>
              <div className="ie-cat-card-meta">Lo envías tú. Sin límite de envíos.</div>
            </div>
            <div role="button" tabIndex={0} className={cn('ie-cat-card', method === 'email' && 'selected')} onClick={() => setMethod('email')} onKeyDown={(e) => e.key === 'Enter' && setMethod('email')}>
              <div className="ie-cat-card-name">✉ Enviar por email</div>
              <div className="ie-cat-card-meta">Desde Supabase. Sin SMTP propio: ~2 emails/hora.</div>
            </div>
            <div role="button" tabIndex={0} className={cn('ie-cat-card', method === 'password' && 'selected')} onClick={() => setMethod('password')} onKeyDown={(e) => e.key === 'Enter' && setMethod('password')}>
              <div className="ie-cat-card-name">🔑 Contraseña temporal</div>
              <div className="ie-cat-card-meta">Sin enlaces. La cambia al entrar por primera vez.</div>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}

export function RoleFormModal({
  open, role, roles, onClose, onSave,
}: {
  open: boolean;
  role: Role | null;          // null = nuevo; si es de sistema se abre en solo lectura
  roles: Role[];
  onClose: () => void;
  onSave: (input: { name: string; description: string | null; permissions: Permissions }, id?: string) => Promise<string | null>;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [perms, setPerms] = useState<Permissions>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const readOnly = Boolean(role?.is_system);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setName(role?.name ?? '');
    setDescription(role?.description ?? '');
    setPerms(role?.permissions ?? { dashboard: 'read' });
  }, [open, role]);

  async function submit() {
    if (!name.trim()) return setError('Ponle un nombre al rol.');
    setBusy(true);
    const clean: Permissions = Object.fromEntries(Object.entries(perms).filter(([, v]) => v && v !== 'none')) as Permissions;
    const err = await onSave({ name: name.trim(), description: description.trim() || null, permissions: clean }, role?.id);
    setBusy(false);
    if (err) setError(err);
    else onClose();
  }

  return (
    <Modal open={open} onClose={onClose} width={680}
      title={readOnly ? `Rol ${role!.name}` : role ? 'Editar rol' : 'Nuevo rol'}
      subtitle={readOnly ? 'Rol del sistema: no se puede modificar. Duplícalo para crear uno a tu medida.' : 'Elige qué puede ver y editar en cada módulo'}
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          <button className="btn-secondary" onClick={onClose} disabled={busy}>{readOnly ? 'Cerrar' : 'Cancelar'}</button>
          {!readOnly && <button className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Guardando…' : 'Guardar rol'}</button>}
        </>
      }>
      {!readOnly && (
        <div className="modal-grid-2" style={{ marginBottom: 6 }}>
          <div className="mf-group">
            <label className="mf-label" htmlFor="rl-name">Nombre *</label>
            <input className="mf-input" id="rl-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Fotografía" />
          </div>
          <div className="mf-group">
            <label className="mf-label" htmlFor="rl-copy">Copiar permisos de…</label>
            <select className="mf-select" id="rl-copy" value="" onChange={(e) => { const r = roles.find((x) => x.id === e.target.value); if (r) setPerms({ ...r.permissions }); }}>
              <option value="">— Elegir rol —</option>
              {roles.filter((r) => r.id !== role?.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
          <div className="mf-group" style={{ gridColumn: '1 / -1' }}>
            <label className="mf-label" htmlFor="rl-desc">Descripción</label>
            <input className="mf-input" id="rl-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Para qué es este rol" />
          </div>
        </div>
      )}
      <div className="modal-section-title">Permisos por módulo</div>
      <div style={{ border: '1px solid var(--border)', borderRadius: 8 }}>
        {MODULES.map((m) => {
          const current = perms[m.id] ?? (m.id === 'dashboard' ? 'read' : 'none');
          return (
            <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 12px', borderBottom: '1px solid var(--border)' }}>
              <span style={{ width: 26 }}>{m.icon}</span>
              <span style={{ flex: 1, fontSize: 13 }}>{m.label}{m.comingSoon && <span className="tag tag-gray" style={{ marginLeft: 6, fontSize: 9 }}>Próximamente</span>}</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {LEVELS.map((l) => (
                  <button key={l.value} type="button" disabled={readOnly}
                    className={cn('pdp-lang-option', current === l.value && 'active')} style={{ fontSize: 11, padding: '3px 9px', cursor: readOnly ? 'default' : 'pointer' }}
                    onClick={() => setPerms((p) => ({ ...p, [m.id]: l.value }))}>{l.label}</button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="modal-section-title">Permisos especiales</div>
      <label className="mf-checkbox" style={{ alignItems: 'flex-start', width: '100%' }}>
        <input type="checkbox" disabled={readOnly} checked={perms.forzar_compliance === 'write'} style={{ marginTop: 3 }}
          onChange={(e) => setPerms((p) => ({ ...p, forzar_compliance: e.target.checked ? 'write' : 'none' }))} />
        <span>⚡ Forzar la publicación sin cumplir compliance
          <div className="mf-hint">Permite publicar un producto con requisitos legales pendientes indicando un motivo, que queda registrado. Por defecto solo lo tiene PIM Manager.</div>
        </span>
      </label>
      <div className="mf-hint" style={{ marginTop: 8 }}>
        «Escritura» en Usuarios permite invitar, cambiar roles y crear roles. Siempre debe quedar al menos un usuario activo con ese permiso.
      </div>
    </Modal>
  );
}
