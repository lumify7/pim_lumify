'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { Modal } from '@/components/ui/Modal';
import { createClient } from '@/lib/supabase/client';
import { useToast } from '@/hooks/useToast';
import type { OrgRow } from '@/components/admin/PlatformOverview';
import type { Plan } from '@/components/admin/PlansPanel';
import { AUDIT_LABEL, INVOICE_STATUS, SUB_STATUS, formatMoney, fromDateInput, parseMoney, toDateInput, usagePct } from '@/lib/admin';
import { formatBytes } from '@/lib/dam';
import { formatNumber, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

type Sub = { plan_id: string; status: string; trial_ends_at: string | null; current_period_end: string | null; notes: string | null; stripe_customer_id: string | null };
type Member = { id: string; email: string; full_name: string | null; status: string; last_access_at: string | null; role: { name: string } | null };
type Invoice = { id: string; number: string | null; amount_cents: number; currency: string; status: string; issued_at: string | null; due_at: string | null; paid_at: string | null; hosted_invoice_url: string | null };
type Audit = { id: number; action: string; created_at: string; details: Record<string, unknown> };

function Usage({ label, used, limit, format = formatNumber }: { label: string; used: number; limit: number | null; format?: (n: number) => string }) {
  const pct = usagePct(used, limit);
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', fontSize: 12, marginBottom: 4 }}>
        <span style={{ flex: 1 }}>{label}</span>
        <span style={{ color: pct !== null && pct >= 90 ? 'var(--danger)' : 'var(--text-secondary)' }}>{format(used)}{limit ? ` / ${format(limit)}` : ' · sin límite'}</span>
      </div>
      {pct !== null && (
        <div style={{ height: 4, background: 'var(--border)', borderRadius: 2 }}>
          <div style={{ height: '100%', width: `${pct}%`, borderRadius: 2, background: pct >= 90 ? 'var(--danger)' : pct >= 70 ? 'var(--warning)' : 'var(--success)' }} />
        </div>
      )}
    </div>
  );
}

export function CompanyDetail({ orgId }: { orgId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const [org, setOrg] = useState<OrgRow | null>(null);
  const [sub, setSub] = useState<Sub | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [subForm, setSubForm] = useState({ plan_id: '', status: 'trialing', trial: '', period_end: '', notes: '' });
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [invForm, setInvForm] = useState({ number: '', amount: '', status: 'open', issued: '', due: '' });
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [reason, setReason] = useState('');
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmName, setConfirmName] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [ov, s, p, m, inv, au] = await Promise.all([
      supabase.rpc('platform_overview'),
      supabase.from('subscriptions').select('plan_id, status, trial_ends_at, current_period_end, notes, stripe_customer_id').eq('organization_id', orgId).maybeSingle(),
      supabase.from('plans').select('*').order('sort_order').order('price_cents'),
      supabase.from('users').select('id, email, full_name, status, last_access_at, role:roles(name)').eq('organization_id', orgId).order('created_at'),
      supabase.from('invoices').select('id, number, amount_cents, currency, status, issued_at, due_at, paid_at, hosted_invoice_url').eq('organization_id', orgId).order('issued_at', { ascending: false, nullsFirst: true }),
      supabase.from('admin_audit_log').select('id, action, created_at, details').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(50),
    ]);
    const row = ((ov.data as unknown as { organizations: OrgRow[] } | null)?.organizations ?? []).find((o) => o.id === orgId) ?? null;
    if (!row) {
      setNotFound(true);
      return;
    }
    setOrg(row);
    setSub(s.data as Sub | null);
    setPlans((p.data ?? []) as Plan[]);
    setMembers((m.data ?? []) as unknown as Member[]);
    setInvoices((inv.data ?? []) as Invoice[]);
    setAudit((au.data ?? []) as Audit[]);
    setSubForm({
      plan_id: s.data?.plan_id ?? p.data?.[0]?.id ?? '', status: s.data?.status ?? 'trialing',
      trial: toDateInput(s.data?.trial_ends_at), period_end: toDateInput(s.data?.current_period_end), notes: s.data?.notes ?? '',
    });
  }, [supabase, orgId]);

  useEffect(() => {
    load();
  }, [load]);

  async function enter() {
    setBusy(true);
    const { error } = await supabase.rpc('start_supervision', { p_org: orgId });
    if (error) {
      setBusy(false);
      return toast('No se ha podido entrar', error.message, 'error');
    }
    window.location.assign('/dashboard');
  }

  async function setStatus(status: 'active' | 'suspended') {
    setBusy(true);
    const { error } = await supabase.rpc('admin_set_org_status', { p_org: orgId, p_status: status, p_reason: reason.trim() || undefined });
    setBusy(false);
    setSuspendOpen(false);
    setReason('');
    if (error) return toast('No se ha podido cambiar el estado', error.message, 'error');
    toast(status === 'suspended' ? 'Empresa suspendida' : 'Empresa reactivada', status === 'suspended' ? 'Sus usuarios ya no pueden entrar.' : 'Sus usuarios vuelven a tener acceso.');
    load();
  }

  /** Borra la empresa con todos sus datos, archivos y cuentas de acceso (Edge Function org-admin). */
  async function deleteOrg() {
    setBusy(true);
    setDeleteError(null);
    const { data, error } = await supabase.functions.invoke('org-admin', {
      body: { action: 'delete', organization_id: orgId, confirm_name: confirmName },
    });
    if (error) {
      let msg = error.message;
      try {
        const b = await (error as { context?: Response }).context?.json();
        if (b?.error) msg = b.error;
      } catch { /* sin cuerpo */ }
      setBusy(false);
      return setDeleteError(msg);
    }
    const r = data as { name: string; users: number; products: number; files: number; users_failed: number };
    toast('Empresa eliminada', `${r.name}: ${r.users} usuario(s), ${formatNumber(r.products)} producto(s) y ${formatNumber(r.files)} archivo(s) borrados.`
      + (r.users_failed ? ` ${r.users_failed} cuenta(s) de acceso no se han podido borrar.` : ''), r.users_failed ? 'error' : undefined);
    router.push('/admin');
  }

  async function saveSub() {
    setBusy(true);
    const { error } = await supabase.rpc('admin_update_subscription', {
      p_org: orgId, p_plan: subForm.plan_id, p_status: subForm.status as 'trialing',
      p_trial_ends_at: fromDateInput(subForm.trial) ?? undefined, p_period_end: fromDateInput(subForm.period_end) ?? undefined,
      p_notes: subForm.notes.trim() || undefined,
    });
    setBusy(false);
    if (error) return toast('No se ha podido guardar', error.message, 'error');
    toast('Suscripción actualizada', org?.name ?? '');
    load();
  }

  async function addInvoice() {
    const amount = parseMoney(invForm.amount);
    if (amount === null) return toast('Importe no válido', 'Ej.: 49 o 49,90', 'error');
    setBusy(true);
    const { error } = await supabase.from('invoices').insert({
      organization_id: orgId, number: invForm.number.trim() || null, amount_cents: amount, status: invForm.status as 'open',
      issued_at: fromDateInput(invForm.issued) ?? new Date().toISOString(), due_at: fromDateInput(invForm.due),
      paid_at: invForm.status === 'paid' ? new Date().toISOString() : null,
    });
    setBusy(false);
    if (error) return toast('No se ha podido registrar', error.message, 'error');
    setInvoiceOpen(false);
    setInvForm({ number: '', amount: '', status: 'open', issued: '', due: '' });
    toast('Factura registrada', formatMoney(amount));
    load();
  }

  async function setInvoiceStatus(inv: Invoice, status: 'paid' | 'void') {
    const { error } = await supabase.from('invoices').update({ status, paid_at: status === 'paid' ? new Date().toISOString() : inv.paid_at }).eq('id', inv.id);
    if (error) return toast('No se ha podido actualizar', error.message, 'error');
    toast(status === 'paid' ? 'Marcada como pagada' : 'Factura anulada', inv.number ?? formatMoney(inv.amount_cents));
    load();
  }

  if (notFound) return <div className="page"><div className="panel">Empresa no encontrada. <Link href="/admin" style={{ color: 'var(--accent)' }}>Volver al panel</Link></div></div>;
  if (!org) return <div className="page"><div className="activity-time">Cargando…</div></div>;

  const plan = plans.find((p) => p.id === org.plan_id);
  const subTag = org.subscription_status ? SUB_STATUS[org.subscription_status] : null;

  return (
    <div className="page">
      <ModulePageHeader icon="★" iconBg="rgba(245,158,11,0.12)" title={org.name}
        subtitle={<><Link href="/admin" style={{ color: 'var(--accent)' }}>Panel de plataforma</Link> · {org.slug} · alta {new Date(org.created_at).toLocaleDateString('es-ES')}</>}
        actions={
          <>
            {org.status === 'active'
              ? <button className="btn-secondary" style={{ color: 'var(--danger)' }} disabled={busy} onClick={() => setSuspendOpen(true)}>Suspender</button>
              : <button className="btn-secondary" disabled={busy} onClick={() => setStatus('active')}>Reactivar</button>}
            <button className="btn-primary" disabled={busy} onClick={enter}>👁 Entrar en su espacio</button>
            <button className="btn-secondary" style={{ color: 'var(--danger)' }} disabled={busy}
              onClick={() => { setConfirmName(''); setDeleteError(null); setDeleteOpen(true); }}>🗑 Eliminar empresa</button>
          </>
        } />

      <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
        {org.status === 'suspended' && <span className="tag tag-red">Empresa suspendida</span>}
        {subTag && <span className={cn('tag', subTag.tag)}>{subTag.label}</span>}
        {plan && <span className="tag tag-indigo">{plan.name} · {formatMoney(plan.price_cents)}/{plan.interval === 'year' ? 'año' : 'mes'}</span>}
        <span className="tag tag-gray">Pagado en total {formatMoney(org.paid_cents)}</span>
        {org.open_invoices > 0 && <span className="tag tag-amber">{org.open_invoices} factura(s) pendiente(s)</span>}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20, alignItems: 'start' }}>
        <div className="panel">
          <div className="panel-title">Plan y suscripción</div>
          <div className="modal-grid-2">
            <div className="mf-group"><label className="mf-label" htmlFor="cs-plan">Plan</label>
              <select className="mf-select" id="cs-plan" value={subForm.plan_id} onChange={(e) => setSubForm((f) => ({ ...f, plan_id: e.target.value }))}>
                {plans.map((p) => <option key={p.id} value={p.id}>{p.name} · {formatMoney(p.price_cents)}/{p.interval === 'year' ? 'año' : 'mes'}{p.is_active ? '' : ' (inactivo)'}</option>)}
              </select></div>
            <div className="mf-group"><label className="mf-label" htmlFor="cs-status">Estado</label>
              <select className="mf-select" id="cs-status" value={subForm.status} onChange={(e) => setSubForm((f) => ({ ...f, status: e.target.value }))}>
                {Object.entries(SUB_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select></div>
            <div className="mf-group"><label className="mf-label" htmlFor="cs-trial">Fin de la prueba</label>
              <input className="mf-input" id="cs-trial" type="date" value={subForm.trial} onChange={(e) => setSubForm((f) => ({ ...f, trial: e.target.value }))} /></div>
            <div className="mf-group"><label className="mf-label" htmlFor="cs-end">Fin del periodo pagado</label>
              <input className="mf-input" id="cs-end" type="date" value={subForm.period_end} onChange={(e) => setSubForm((f) => ({ ...f, period_end: e.target.value }))} /></div>
            <div className="mf-group" style={{ gridColumn: '1 / -1' }}><label className="mf-label" htmlFor="cs-notes">Notas internas</label>
              <input className="mf-input" id="cs-notes" value={subForm.notes} onChange={(e) => setSubForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Acuerdos, descuentos…" /></div>
          </div>
          <button className="btn-primary" style={{ marginTop: 12 }} disabled={busy || !subForm.plan_id} onClick={saveSub}>Guardar suscripción</button>
          {sub?.stripe_customer_id && <div className="mf-hint" style={{ marginTop: 8 }}>Cliente de Stripe: {sub.stripe_customer_id}</div>}
        </div>

        <div className="panel">
          <div className="panel-title">Uso del plan</div>
          <Usage label="Usuarios activos" used={org.users} limit={org.max_users} />
          <Usage label="Productos" used={org.products} limit={org.max_products} />
          <Usage label="Almacenamiento DAM" used={org.storage_bytes} limit={org.max_storage_mb ? org.max_storage_mb * 1024 * 1024 : null} format={formatBytes} />
          <div className="view-row"><span className="view-label">Canales</span><span className="view-val">{formatNumber(org.channels)}</span></div>
          <div className="view-row"><span className="view-label">Idiomas</span><span className="view-val">{org.locales.join(', ')}</span></div>
          <div className="view-row"><span className="view-label">Última actividad</span><span className="view-val">{org.last_activity ? timeAgo(org.last_activity) : '—'}</span></div>
        </div>

        <div className="panel">
          <div className="panel-title">Usuarios · {members.length}</div>
          {members.map((m) => (
            <div key={m.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '7px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 500 }}>{m.full_name || m.email}</div>
                <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{m.email}</div>
              </div>
              <span className="tag tag-indigo">{m.role?.name}</span>
              <span className={cn('tag', m.status === 'active' ? 'tag-green' : m.status === 'invited' ? 'tag-amber' : 'tag-gray')}>{m.status === 'active' ? 'Activo' : m.status === 'invited' ? 'Invitado' : 'Desactivado'}</span>
              <span style={{ color: 'var(--text-muted)', fontSize: 11, width: 90, textAlign: 'right' }}>{m.last_access_at ? timeAgo(m.last_access_at) : 'Nunca'}</span>
            </div>
          ))}
          <div className="mf-hint" style={{ marginTop: 8 }}>Para gestionar sus usuarios y roles, entra en su espacio → Usuarios.</div>
        </div>

        <div className="panel">
          <div className="panel-title">Facturas <button className="mini-btn" onClick={() => setInvoiceOpen(true)}>+ Registrar</button></div>
          {!invoices.length ? <div className="activity-time">Sin facturas.</div> : invoices.map((i) => {
            const st = INVOICE_STATUS[i.status];
            return (
              <div key={i.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '7px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                <span style={{ flex: 1 }}>{i.number ?? 'Sin número'}<span style={{ color: 'var(--text-muted)' }}> · {i.issued_at ? new Date(i.issued_at).toLocaleDateString('es-ES') : '—'}</span></span>
                <strong>{formatMoney(i.amount_cents, i.currency)}</strong>
                <span className={cn('tag', st?.tag)}>{st?.label ?? i.status}</span>
                {i.hosted_invoice_url && <a href={i.hosted_invoice_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>↗</a>}
                {i.status === 'open' && <button className="mini-btn" onClick={() => setInvoiceStatus(i, 'paid')}>Pagada</button>}
                {(i.status === 'open' || i.status === 'draft') && <button className="mini-btn" onClick={() => setInvoiceStatus(i, 'void')}>Anular</button>}
              </div>
            );
          })}
        </div>

        <div className="panel" style={{ gridColumn: '1 / -1' }}>
          <div className="panel-title">Auditoría de la plataforma en esta empresa</div>
          {!audit.length ? <div className="activity-time">Sin acciones registradas.</div> : audit.map((a) => (
            <div key={a.id} style={{ display: 'flex', gap: 10, padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
              <span style={{ width: 120, color: 'var(--text-muted)' }} title={new Date(a.created_at).toLocaleString('es-ES')}>{timeAgo(a.created_at)}</span>
              <span style={{ flex: 1 }}>{AUDIT_LABEL[a.action] ?? a.action}{typeof a.details?.reason === 'string' && a.details.reason ? ` · ${a.details.reason}` : ''}</span>
            </div>
          ))}
        </div>
      </div>

      <Modal open={suspendOpen} onClose={() => !busy && setSuspendOpen(false)} title={`Suspender ${org.name}`}
        subtitle="Sus usuarios no podrán entrar hasta que la reactives. No se borra ningún dato."
        footer={
          <>
            <button className="btn-secondary" onClick={() => setSuspendOpen(false)} disabled={busy}>Cancelar</button>
            <button className="btn-danger" onClick={() => setStatus('suspended')} disabled={busy}>Suspender</button>
          </>
        }>
        <div className="mf-group"><label className="mf-label" htmlFor="sp-reason">Motivo (queda en la auditoría)</label>
          <input className="mf-input" id="sp-reason" autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej.: impago" /></div>
      </Modal>

      <Modal open={deleteOpen} onClose={() => !busy && setDeleteOpen(false)} title={`Eliminar ${org.name}`}
        subtitle="Se borra para siempre. No se puede deshacer."
        footer={
          <>
            {deleteError && <span className="mf-error" style={{ marginRight: 'auto' }}>{deleteError}</span>}
            <button className="btn-secondary" onClick={() => setDeleteOpen(false)} disabled={busy}>Cancelar</button>
            <button className="btn-danger" onClick={deleteOrg} disabled={busy || confirmName.trim() !== org.name}>
              {busy ? 'Eliminando…' : 'Eliminar para siempre'}
            </button>
          </>
        }>
        <div style={{ padding: '10px 14px', borderRadius: 8, background: 'var(--danger-soft)', border: '1px solid rgba(239,68,68,0.3)', fontSize: 13, lineHeight: 1.6, marginBottom: 14 }}>
          Se eliminarán <strong>todos sus datos</strong>: {formatNumber(org.users)} usuario(s) y sus cuentas de acceso, {formatNumber(org.products)} producto(s),
          los archivos del DAM ({formatBytes(org.storage_bytes)}), categorías, atributos, canales, workflows, suscripción y facturas.
          {org.subscription_status && ['active', 'past_due'].includes(org.subscription_status) && sub?.stripe_customer_id
            ? <><br />⚠ Tiene una suscripción en Stripe: cancélala antes de eliminarla.</> : null}
        </div>
        <div className="mf-group"><label className="mf-label" htmlFor="del-name">Para confirmar, escribe el nombre de la empresa: <strong>{org.name}</strong></label>
          <input className="mf-input" id="del-name" autoComplete="off" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={org.name} /></div>
        <span className="mf-hint">Queda registrado en la auditoría de la plataforma.</span>
      </Modal>

      <Modal open={invoiceOpen} onClose={() => !busy && setInvoiceOpen(false)} title="Registrar factura" subtitle="Para cobros fuera de Stripe (transferencia, acuerdos…)"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setInvoiceOpen(false)} disabled={busy}>Cancelar</button>
            <button className="btn-primary" onClick={addInvoice} disabled={busy}>Registrar</button>
          </>
        }>
        <div className="modal-grid-2">
          <div className="mf-group"><label className="mf-label" htmlFor="iv-num">Número</label>
            <input className="mf-input" id="iv-num" value={invForm.number} onChange={(e) => setInvForm((f) => ({ ...f, number: e.target.value }))} placeholder="2026-0001" /></div>
          <div className="mf-group"><label className="mf-label" htmlFor="iv-amt">Importe (€) *</label>
            <input className="mf-input" id="iv-amt" inputMode="decimal" value={invForm.amount} onChange={(e) => setInvForm((f) => ({ ...f, amount: e.target.value }))} placeholder="49,90" /></div>
          <div className="mf-group"><label className="mf-label" htmlFor="iv-st">Estado</label>
            <select className="mf-select" id="iv-st" value={invForm.status} onChange={(e) => setInvForm((f) => ({ ...f, status: e.target.value }))}>
              <option value="open">Pendiente</option><option value="paid">Pagada</option><option value="draft">Borrador</option>
            </select></div>
          <div className="mf-group"><label className="mf-label" htmlFor="iv-iss">Fecha de emisión</label>
            <input className="mf-input" id="iv-iss" type="date" value={invForm.issued} onChange={(e) => setInvForm((f) => ({ ...f, issued: e.target.value }))} /></div>
          <div className="mf-group"><label className="mf-label" htmlFor="iv-due">Vencimiento</label>
            <input className="mf-input" id="iv-due" type="date" value={invForm.due} onChange={(e) => setInvForm((f) => ({ ...f, due: e.target.value }))} /></div>
        </div>
      </Modal>
    </div>
  );
}
