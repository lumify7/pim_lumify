'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { createClient } from '@/lib/supabase/client';
import { useToast } from '@/hooks/useToast';
import { formatMoney, parseMoney } from '@/lib/admin';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

export type Plan = {
  id: string; code: string; name: string; description: string | null; price_cents: number; currency: string;
  interval: 'month' | 'year'; max_users: number | null; max_products: number | null; max_assets: number | null; max_storage_mb: number | null;
  trial_days: number; stripe_price_id: string | null; is_active: boolean; is_default: boolean; contact_sales: boolean; sort_order: number;
};

type Form = {
  code: string; name: string; description: string; price: string; interval: 'month' | 'year';
  max_users: string; max_products: string; max_assets: string; max_storage_gb: string; trial_days: string;
  stripe_price_id: string; is_active: boolean; is_default: boolean; contact_sales: boolean;
};

const EMPTY: Form = {
  code: '', name: '', description: '', price: '0', interval: 'month', max_users: '', max_products: '', max_assets: '', max_storage_gb: '',
  trial_days: '0', stripe_price_id: '', is_active: true, is_default: false, contact_sales: false,
};

const intOrNull = (s: string) => (s.trim() === '' ? null : Number.isInteger(Number(s)) && Number(s) >= 0 ? Number(s) : NaN);

export function PlansPanel({ onChanged }: { onChanged: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [editing, setEditing] = useState<Plan | 'new' | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [p, s] = await Promise.all([
      supabase.from('plans').select('*').order('sort_order').order('price_cents'),
      supabase.from('subscriptions').select('plan_id'),
    ]);
    setPlans((p.data ?? []) as Plan[]);
    const counts: Record<string, number> = {};
    (s.data ?? []).forEach((x) => (counts[x.plan_id] = (counts[x.plan_id] ?? 0) + 1));
    setUsage(counts);
  }, [supabase]);

  useEffect(() => {
    load();
  }, [load]);

  function open(p: Plan | 'new') {
    setError(null);
    setEditing(p);
    setForm(p === 'new' ? EMPTY : {
      code: p.code, name: p.name, description: p.description ?? '', price: String(p.price_cents / 100).replace('.', ','),
      interval: p.interval, max_users: p.max_users?.toString() ?? '', max_products: p.max_products?.toString() ?? '', max_assets: p.max_assets?.toString() ?? '',
      max_storage_gb: p.max_storage_mb ? String(p.max_storage_mb / 1024).replace('.', ',') : '', trial_days: String(p.trial_days),
      stripe_price_id: p.stripe_price_id ?? '', is_active: p.is_active, is_default: p.is_default, contact_sales: p.contact_sales,
    });
  }

  async function save() {
    const price = parseMoney(form.price);
    const users = intOrNull(form.max_users);
    const products = intOrNull(form.max_products);
    const assets = intOrNull(form.max_assets);
    const trial = intOrNull(form.trial_days);
    const gb = form.max_storage_gb.trim() === '' ? null : Number(form.max_storage_gb.replace(',', '.'));
    if (!/^[a-z0-9_-]+$/.test(form.code.trim())) return setError('El código solo admite minúsculas, números, - y _.');
    if (!form.name.trim()) return setError('El plan necesita un nombre.');
    if (price === null) return setError('Precio no válido (ej.: 49 o 49,90).');
    if ([users, products, assets, trial].some((x) => Number.isNaN(x)) || (gb !== null && !(gb >= 0))) return setError('Los límites deben ser números enteros positivos (vacío = ilimitado).');
    setBusy(true);
    const row = {
      code: form.code.trim(), name: form.name.trim(), description: form.description.trim() || null, price_cents: price,
      interval: form.interval, max_users: users, max_products: products, max_assets: assets, max_storage_mb: gb === null ? null : Math.round(gb * 1024),
      trial_days: trial ?? 0, stripe_price_id: form.stripe_price_id.trim() || null, is_active: form.is_active, is_default: form.is_default,
      contact_sales: form.contact_sales,
    };
    // Solo puede haber un plan por defecto (el que reciben las empresas nuevas)
    if (row.is_default) await supabase.from('plans').update({ is_default: false }).eq('is_default', true).neq('id', editing === 'new' ? '00000000-0000-0000-0000-000000000000' : editing!.id);
    const { error } = editing === 'new'
      ? await supabase.from('plans').insert({ ...row, sort_order: plans.length })
      : await supabase.from('plans').update(row).eq('id', editing!.id);
    setBusy(false);
    if (error) return setError(error.code === '23505' ? 'Ya existe un plan con ese código.' : error.message);
    toast(editing === 'new' ? 'Plan creado' : 'Plan actualizado', row.name);
    setEditing(null);
    load();
    onChanged();
  }

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <>
      <div style={{ display: 'flex', marginBottom: 12 }}>
        <span className="mf-hint" style={{ alignSelf: 'center' }}>Las empresas nuevas reciben el plan marcado «Por defecto». Vacío en un límite = ilimitado.</span>
        <button className="btn-primary" style={{ marginLeft: 'auto' }} onClick={() => open('new')}>+ Nuevo plan</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
        {plans.map((p) => (
          <div key={p.id} className="ie-cat-card" style={{ cursor: 'default', display: 'flex', flexDirection: 'column', gap: 6, opacity: p.is_active ? 1 : 0.55 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div className="ie-cat-card-name" style={{ flex: 1 }}>{p.name}</div>
              {p.is_default && <span className="tag tag-indigo">Por defecto</span>}
              {!p.is_active && <span className="tag tag-gray">Inactivo</span>}
            </div>
            <div style={{ fontSize: 20, fontWeight: 600 }}>{p.contact_sales ? 'A medida' : <>{formatMoney(p.price_cents, p.currency)}<span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 400 }}> / {p.interval === 'year' ? 'año' : 'mes'}</span></>}</div>
            {p.description && <div className="ie-cat-card-meta">{p.description}</div>}
            <div className="ie-cat-card-meta">
              {p.max_users ? `${p.max_users} usuarios` : 'Usuarios ilimitados'} · {p.max_products ? `${formatNumber(p.max_products)} productos` : 'Productos ilimitados'} · {p.max_assets ? `${formatNumber(p.max_assets)} assets` : 'Assets ilimitados'} · {p.max_storage_mb ? `${formatNumber(p.max_storage_mb / 1024)} GB` : 'Almacenamiento ilimitado'}
            </div>
            <div className="ie-cat-card-meta">
              {p.trial_days ? `${p.trial_days} días de prueba · ` : ''}{usage[p.id] ?? 0} empresa(s){p.stripe_price_id ? ' · 💳 Stripe' : ''}{p.contact_sales ? ' · 🤝 Contactar' : ''}
            </div>
            <div><button className="mini-btn" onClick={() => open(p)}>✎ Editar</button></div>
          </div>
        ))}
      </div>

      <Modal open={Boolean(editing)} onClose={() => !busy && setEditing(null)} width={640} title={editing === 'new' ? 'Nuevo plan' : 'Editar plan'}
        footer={
          <>
            {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
            <button className="btn-secondary" onClick={() => setEditing(null)} disabled={busy}>Cancelar</button>
            <button className="btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar plan'}</button>
          </>
        }>
        <div className="modal-grid-2">
          <div className="mf-group"><label className="mf-label" htmlFor="pl-name">Nombre *</label>
            <input className="mf-input" id="pl-name" autoFocus value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Ej: Profesional" /></div>
          <div className="mf-group"><label className="mf-label" htmlFor="pl-code">Código *</label>
            <input className="mf-input" id="pl-code" value={form.code} disabled={editing !== 'new' && editing?.code === 'trial'} onChange={(e) => set('code', e.target.value.toLowerCase())} placeholder="profesional" /></div>
          <div className="mf-group" style={{ gridColumn: '1 / -1' }}><label className="mf-label" htmlFor="pl-desc">Descripción</label>
            <input className="mf-input" id="pl-desc" value={form.description} onChange={(e) => set('description', e.target.value)} /></div>
          <div className="mf-group"><label className="mf-label" htmlFor="pl-price">Precio (€, sin IVA)</label>
            <input className="mf-input" id="pl-price" inputMode="decimal" value={form.price} onChange={(e) => set('price', e.target.value)} /></div>
          <div className="mf-group"><label className="mf-label" htmlFor="pl-int">Periodicidad</label>
            <select className="mf-select" id="pl-int" value={form.interval} onChange={(e) => set('interval', e.target.value as Form['interval'])}>
              <option value="month">Mensual</option><option value="year">Anual</option>
            </select></div>
          <div className="mf-group"><label className="mf-label" htmlFor="pl-users">Máx. usuarios</label>
            <input className="mf-input" id="pl-users" inputMode="numeric" placeholder="Ilimitado" value={form.max_users} onChange={(e) => set('max_users', e.target.value)} /></div>
          <div className="mf-group"><label className="mf-label" htmlFor="pl-prod">Máx. productos</label>
            <input className="mf-input" id="pl-prod" inputMode="numeric" placeholder="Ilimitado" value={form.max_products} onChange={(e) => set('max_products', e.target.value)} /></div>
          <div className="mf-group"><label className="mf-label" htmlFor="pl-assets">Máx. assets (DAM)</label>
            <input className="mf-input" id="pl-assets" inputMode="numeric" placeholder="Ilimitado" value={form.max_assets} onChange={(e) => set('max_assets', e.target.value)} /></div>
          <div className="mf-group"><label className="mf-label" htmlFor="pl-gb">Almacenamiento DAM (GB)</label>
            <input className="mf-input" id="pl-gb" inputMode="decimal" placeholder="Ilimitado" value={form.max_storage_gb} onChange={(e) => set('max_storage_gb', e.target.value)} /></div>
          <div className="mf-group"><label className="mf-label" htmlFor="pl-trial">Días de prueba</label>
            <input className="mf-input" id="pl-trial" inputMode="numeric" value={form.trial_days} onChange={(e) => set('trial_days', e.target.value)} /></div>
          <div className="mf-group" style={{ gridColumn: '1 / -1' }}><label className="mf-label" htmlFor="pl-stripe">ID de precio en Stripe (opcional)</label>
            <input className="mf-input" id="pl-stripe" placeholder="price_…" value={form.stripe_price_id} onChange={(e) => set('stripe_price_id', e.target.value)} />
            <span className="mf-hint">Precio recurrente de Stripe con el que se cobra este plan (en modo prueba o real, según las claves configuradas).</span></div>
        </div>
        <div style={{ display: 'flex', gap: 16, marginTop: 12, flexWrap: 'wrap' }}>
          <label className="mf-checkbox"><input type="checkbox" checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)} /> Activo</label>
          <label className="mf-checkbox"><input type="checkbox" checked={form.is_default} onChange={(e) => set('is_default', e.target.checked)} /> Por defecto para empresas nuevas</label>
          <label className="mf-checkbox"><input type="checkbox" checked={form.contact_sales} onChange={(e) => set('contact_sales', e.target.checked)} /> A medida (contactar con ventas)</label>
        </div>
        <div className={cn('mf-hint')} style={{ marginTop: 8 }}>Los límites se muestran en el panel con el uso de cada empresa; todavía no bloquean el alta de datos.</div>
      </Modal>
    </>
  );
}
