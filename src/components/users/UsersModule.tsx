'use client';

import { useMemo, useState } from 'react';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { InviteModal, LinkBox, PasswordBox, RoleFormModal, permissionSummary } from '@/components/users/UserModals';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useToast } from '@/hooks/useToast';
import { useUsers, type OrgUser, type Role } from '@/hooks/useUsers';
import { downloadCsv, toCsv } from '@/lib/csv';
import { formatNumber, timeAgo } from '@/lib/format';
import { MODULES } from '@/lib/modules';
import { cn } from '@/lib/utils';

const GRID = '1.4fr 160px 80px 150px 110px 110px 170px';
const head = { padding: '10px 14px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.5px', color: 'var(--text-muted)' } as const;
const STATUS_TAG: Record<OrgUser['status'], { label: string; tag: string }> = {
  active: { label: 'Activo', tag: 'tag-green' },
  invited: { label: 'Invitación pendiente', tag: 'tag-amber' },
  inactive: { label: 'Desactivado', tag: 'tag-gray' },
};

export function UsersModule({ canWrite }: { canWrite: boolean }) {
  const me = useCurrentUser();
  const toast = useToast();
  const u = useUsers();
  const [tab, setTab] = useState<'users' | 'roles'>('users');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<{ role: Role | null } | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'user'; item: OrgUser } | { kind: 'role'; item: Role } | null>(null);
  const [linkFor, setLinkFor] = useState<{ email: string; link?: string; password?: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const roleOf = (id: string) => u.roles.find((r) => r.id === id);
  const list = useMemo(() => {
    const t = search.trim().toLowerCase();
    return u.users.filter((x) => (roleFilter === 'all' || x.role_id === roleFilter)
      && (statusFilter === 'all' || x.status === statusFilter)
      && (!t || x.email.toLowerCase().includes(t) || (x.full_name ?? '').toLowerCase().includes(t)));
  }, [u.users, search, roleFilter, statusFilter]);

  async function run(key: string, fn: () => Promise<string | null>, ok: string) {
    setBusy(key);
    const err = await fn();
    setBusy(null);
    if (err) toast('No se ha podido completar', err, 'error');
    else toast(ok, '');
  }

  async function resend(user: OrgUser, sendEmail: boolean) {
    setBusy(user.id);
    const res = await u.resend(user.id, sendEmail);
    setBusy(null);
    if (!res.ok) return toast('No se ha podido reenviar', res.error ?? '', 'error');
    if (res.link) setLinkFor({ email: user.email, link: res.link });
    else toast('Email enviado', `Se ha enviado un enlace de acceso a ${user.email}.`);
  }

  async function tempPassword(user: OrgUser) {
    if (!window.confirm(`¿Generar una contraseña temporal para ${user.email}? Su contraseña actual dejará de funcionar.`)) return;
    setBusy(user.id);
    const res = await u.tempPassword(user.id);
    setBusy(null);
    if (!res.ok || !res.password) return toast('No se ha podido generar', res.error ?? '', 'error');
    setLinkFor({ email: user.email, password: res.password });
  }

  function exportUsers() {
    downloadCsv(`usuarios-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(
      ['email', 'nombre', 'rol', 'estado', 'ultimo_acceso', 'alta'],
      u.users.map((x) => [x.email, x.full_name ?? '', roleOf(x.role_id)?.name ?? '', STATUS_TAG[x.status].label, x.last_access_at ?? '', x.created_at]),
    ));
  }

  const customRoles = u.roles.filter((r) => !r.is_system).length;

  return (
    <div className={cn('page', !canWrite && 'pim-readonly')}>
      <ModulePageHeader icon="◑" iconBg="rgba(245,158,11,0.12)" title="Usuarios, Roles & Permisos"
        subtitle={`Control de acceso de ${me.organization.name}`}
        actions={
          <>
            <span className="pim-readonly-badge">👁 Solo lectura</span>
            <button className="btn-secondary" onClick={exportUsers}>↓ Exportar usuarios</button>
            {canWrite && <button className="btn-primary" onClick={() => setInviteOpen(true)}>+ Invitar usuario</button>}
          </>
        } />

      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--warning)' }}>{formatNumber(u.users.filter((x) => x.status === 'active').length)}</div><div className="stat-chip-lbl">Usuarios activos</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{formatNumber(u.roles.length)}</div><div className="stat-chip-lbl">Roles definidos{customRoles ? ` (${customRoles} propios)` : ''}</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--text-muted)' }}>{formatNumber(u.users.filter((x) => x.status === 'inactive').length)}</div><div className="stat-chip-lbl">Desactivados</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{formatNumber(u.users.filter((x) => x.status === 'invited').length)}</div><div className="stat-chip-lbl">Invitaciones pendientes</div></div>
      </div>

      <div className="ie-tabs">
        <button className={cn('ie-tab', tab === 'users' && 'active')} onClick={() => setTab('users')}>Usuarios ({u.users.length})</button>
        <button className={cn('ie-tab', tab === 'roles' && 'active')} onClick={() => setTab('roles')}>Roles ({u.roles.length})</button>
      </div>

      {u.error && <div className="mf-error" style={{ marginBottom: 12 }}>{u.error}</div>}

      {tab === 'users' ? (
        <>
          <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
            <input className="cat-search-input" style={{ flex: 1, minWidth: 200 }} placeholder="Buscar por nombre o email…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="cat-filter-select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filtrar por rol">
              <option value="all">Todos los roles</option>
              {u.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <select className="cat-filter-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filtrar por estado">
              <option value="all">Todos los estados</option>
              <option value="active">Activos</option>
              <option value="invited">Invitación pendiente</option>
              <option value="inactive">Desactivados</option>
            </select>
          </div>

          <div className="pdp-table-wrap" style={{ overflowX: 'auto' }}>
            <div style={{ display: 'grid', gridTemplateColumns: GRID, background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)', minWidth: 980 }}>
              {['Usuario / Email', 'Rol', 'Locales', 'Módulos accesibles', 'Últ. acceso', 'Estado', ''].map((h, i) => <div key={i} style={head}>{h}</div>)}
            </div>
            {u.loading ? <div style={{ padding: 20, color: 'var(--text-muted)' }}>Cargando…</div> : !list.length ? (
              <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>No hay usuarios con estos filtros.</div>
            ) : list.map((x) => {
              const isMe = x.id === me.id;
              const role = roleOf(x.role_id);
              const st = STATUS_TAG[x.status];
              return (
                <div key={x.id} style={{ display: 'grid', gridTemplateColumns: GRID, borderBottom: '1px solid var(--border)', minWidth: 980, alignItems: 'center', opacity: x.status === 'inactive' ? 0.6 : 1 }}>
                  <div style={{ padding: '10px 14px', minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>{x.full_name || '—'}{isMe && <span className="tag tag-indigo" style={{ marginLeft: 6, fontSize: 9 }}>Tú</span>}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.email}</div>
                  </div>
                  <div style={{ padding: '10px 14px' }}>
                    {canWrite && !isMe ? (
                      <select className="pdp-filter-select" style={{ maxWidth: 150 }} value={x.role_id} disabled={busy === x.id} aria-label={`Rol de ${x.email}`}
                        onChange={(e) => run(x.id, () => u.updateUser(x.id, { role_id: e.target.value }), `Rol cambiado a ${roleOf(e.target.value)?.name}`)}>
                        {u.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    ) : <span className="tag tag-indigo">{role?.name ?? '—'}</span>}
                  </div>
                  <div style={{ padding: '10px 14px', fontSize: 11, color: 'var(--text-secondary)' }}>{x.locales.join(', ')}</div>
                  <div style={{ padding: '10px 14px', fontSize: 11, color: 'var(--text-secondary)' }} title={role ? MODULES.filter((m) => (role.permissions[m.id] ?? 'none') !== 'none').map((m) => `${m.label}: ${role.permissions[m.id] === 'write' ? 'edición' : 'lectura'}`).join('\n') : ''}>
                    {role ? permissionSummary(role.permissions) : '—'}
                  </div>
                  <div style={{ padding: '10px 14px', fontSize: 11, color: 'var(--text-muted)' }}>{x.last_access_at ? timeAgo(x.last_access_at) : 'Nunca'}</div>
                  <div style={{ padding: '10px 14px' }}><span className={cn('tag', st.tag)}>{st.label}</span></div>
                  <div style={{ padding: '10px 14px', display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {canWrite && !isMe && x.status === 'invited' && (
                      <>
                        <button className="mini-btn" disabled={busy === x.id} onClick={() => resend(x, false)} title="Generar un nuevo enlace de acceso">🔗 Enlace</button>
                        <button className="mini-btn" disabled={busy === x.id} onClick={() => resend(x, true)} title="Enviar un nuevo enlace por email">✉</button>
                      </>
                    )}
                    {canWrite && !isMe && x.status !== 'inactive' && (
                      <button className="mini-btn" disabled={busy === x.id} onClick={() => tempPassword(x)} title="Generar una contraseña temporal (no depende de los emails de Supabase)">🔑</button>
                    )}
                    {canWrite && !isMe && x.status === 'active' && (
                      <button className="mini-btn" disabled={busy === x.id} onClick={() => run(x.id, () => u.updateUser(x.id, { status: 'inactive' }), 'Usuario desactivado')}>Desactivar</button>
                    )}
                    {canWrite && !isMe && x.status === 'inactive' && (
                      <button className="mini-btn" disabled={busy === x.id} onClick={() => run(x.id, () => u.updateUser(x.id, { status: 'active' }), 'Usuario reactivado')}>Reactivar</button>
                    )}
                    {canWrite && !isMe && <button className="mini-btn" disabled={busy === x.id} onClick={() => setConfirm({ kind: 'user', item: x })} aria-label={`Eliminar ${x.email}`}>✕</button>}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mf-hint" style={{ marginTop: 10 }}>
            Un usuario desactivado no puede entrar, pero conserva su historial. Eliminar borra su cuenta definitivamente.
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', marginBottom: 12 }}>
            {canWrite && <button className="btn-primary" style={{ marginLeft: 'auto' }} onClick={() => setEditingRole({ role: null })}>+ Nuevo rol</button>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
            {u.roles.map((r) => {
              const count = u.users.filter((x) => x.role_id === r.id).length;
              return (
                <div key={r.id} className="ie-cat-card" style={{ cursor: 'default', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div className="ie-cat-card-name" style={{ flex: 1 }}>{r.name}</div>
                    <span className={cn('tag', r.is_system ? 'tag-gray' : 'tag-indigo')}>{r.is_system ? 'Sistema' : 'Personalizado'}</span>
                  </div>
                  {r.description && <div className="ie-cat-card-meta">{r.description}</div>}
                  <div className="ie-cat-card-meta">{permissionSummary(r.permissions)} · {count} usuario{count === 1 ? '' : 's'}</div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {MODULES.filter((m) => r.permissions[m.id] === 'write').map((m) => <span key={m.id} className="tag tag-green" style={{ fontSize: 9 }}>{m.label}</span>)}
                    {MODULES.filter((m) => r.permissions[m.id] === 'read').map((m) => <span key={m.id} className="tag tag-gray" style={{ fontSize: 9 }}>{m.label}</span>)}
                    {r.permissions.forzar_compliance === 'write' && <span className="tag tag-amber" style={{ fontSize: 9 }}>⚡ Forzar publicación</span>}
                  </div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                    <button className="mini-btn" onClick={() => setEditingRole({ role: r })}>{r.is_system || !canWrite ? 'Ver permisos' : '✎ Editar'}</button>
                    {canWrite && (
                      <button className="mini-btn" onClick={() => setEditingRole({ role: { ...r, id: '', name: `${r.name} (copia)`, is_system: false } })}>⧉ Duplicar</button>
                    )}
                    {canWrite && !r.is_system && <button className="mini-btn" onClick={() => setConfirm({ kind: 'role', item: r })}>🗑</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <InviteModal open={inviteOpen} roles={u.roles} onClose={() => setInviteOpen(false)} onInvite={u.invite} />

      <RoleFormModal open={Boolean(editingRole)} role={editingRole?.role ?? null} roles={u.roles} onClose={() => setEditingRole(null)}
        onSave={async (input, id) => {
          const err = await u.saveRole(input, id || undefined);
          if (!err) toast(id ? 'Rol actualizado' : 'Rol creado', input.name);
          return err;
        }} />

      <Modal open={Boolean(linkFor)} onClose={() => setLinkFor(null)} title={linkFor?.password ? 'Contraseña temporal' : 'Nuevo enlace de acceso'} subtitle={linkFor?.email}
        footer={<button className="btn-primary" onClick={() => setLinkFor(null)}>Hecho</button>}>
        {linkFor?.password ? <PasswordBox email={linkFor.email} password={linkFor.password} /> : linkFor?.link ? <LinkBox link={linkFor.link} /> : null}
      </Modal>

      <ConfirmDialog open={Boolean(confirm)}
        title={confirm?.kind === 'user' ? `Eliminar a ${confirm.item.email}` : `Eliminar el rol "${confirm?.item.name}"`}
        message={confirm?.kind === 'user'
          ? 'Se borrará su cuenta y no podrá volver a entrar. Su historial de cambios se conserva sin su nombre. Si solo quieres quitarle el acceso, desactívalo.'
          : 'Solo se puede eliminar si ningún usuario lo tiene asignado.'}
        busy={Boolean(busy)}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          if (!confirm) return;
          setBusy('confirm');
          const err = confirm.kind === 'user' ? (await u.removeUser(confirm.item.id)).error ?? null : await u.deleteRole(confirm.item.id);
          setBusy(null);
          if (err) toast('No se ha podido eliminar', err, 'error');
          else toast('Eliminado', confirm.kind === 'user' ? confirm.item.email : confirm.item.name);
          setConfirm(null);
        }} />
    </div>
  );
}
