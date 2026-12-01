'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useToast } from '@/hooks/useToast';
import { formatBytes } from '@/lib/dam';
import { formatNumber } from '@/lib/format';
import type { Json } from '@/lib/types/database';

const TIMEZONES = ['Europe/Madrid', 'Atlantic/Canary', 'Europe/Lisbon', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'America/Mexico_City', 'America/Bogota', 'America/New_York'];
const DATE_FORMATS = ['DD/MM/AAAA', 'AAAA-MM-DD', 'MM/DD/AAAA'];

type Settings = { timezone?: string; date_format?: string };
type Summary = {
  users: number; invited: number; products: number; attributes: number; categories: number;
  assets: number; storage_bytes: number; channels: number;
  plan: { name: string; status: string; trial_ends_at: string | null } | null;
};

const PLAN_STATUS: Record<string, string> = { trialing: 'Periodo de prueba', active: 'Activo', past_due: 'Pago pendiente', canceled: 'Cancelado', unpaid: 'Impagado' };

/** Datos de la empresa, ajustes generales y resumen de la cuenta. */
export function CompanySettings({ canWrite }: { canWrite: boolean }) {
  const user = useCurrentUser();
  const toast = useToast();
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [name, setName] = useState(user.organization.name);
  const [slug, setSlug] = useState(user.organization.slug);
  const [settings, setSettings] = useState<Settings>({});
  const [saved, setSaved] = useState<{ name: string; settings: Settings } | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const [org, sum] = await Promise.all([
        supabase.from('organizations').select('name, slug, settings').eq('id', user.organization.id).single(),
        supabase.rpc('org_summary'),
      ]);
      if (org.data) {
        const s = (org.data.settings ?? {}) as Settings;
        setName(org.data.name);
        setSlug(org.data.slug);
        setSettings(s);
        setSaved({ name: org.data.name, settings: s });
      }
      setSummary((sum.data ?? null) as Summary | null);
    })();
  }, [supabase, user.organization.id]);

  const dirty = saved && (name.trim() !== saved.name || JSON.stringify(settings) !== JSON.stringify(saved.settings));

  async function save() {
    if (!name.trim()) return toast('Falta el nombre', 'La empresa debe tener un nombre.', 'error');
    setBusy(true);
    const { error } = await supabase.from('organizations')
      .update({ name: name.trim(), settings: settings as NonNullable<Json> }).eq('id', user.organization.id);
    setBusy(false);
    if (error) return toast('No se ha podido guardar', error.code === '42501' ? 'No tienes permiso para cambiar la configuración.' : error.message, 'error');
    setSaved({ name: name.trim(), settings });
    toast('Configuración guardada', name.trim());
    router.refresh();
  }

  return (
    <>
      <div className="panel">
        <div className="panel-title">Empresa</div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="co-name">Nombre de la empresa</label>
          <input className="mf-input" id="co-name" value={name} readOnly={!canWrite} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="view-row" style={{ marginTop: 10 }}><span className="view-label">Identificador</span><span className="view-val"><code style={{ fontFamily: 'var(--font-dm-mono)', color: 'var(--accent)' }}>{slug}</code></span></div>
        <div className="modal-grid-2" style={{ marginTop: 12 }}>
          <div className="mf-group">
            <label className="mf-label" htmlFor="co-tz">Zona horaria</label>
            <select className="mf-select" id="co-tz" disabled={!canWrite} value={settings.timezone ?? 'Europe/Madrid'} onChange={(e) => setSettings((s) => ({ ...s, timezone: e.target.value }))}>
              {TIMEZONES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="mf-group">
            <label className="mf-label" htmlFor="co-df">Formato de fecha</label>
            <select className="mf-select" id="co-df" disabled={!canWrite} value={settings.date_format ?? 'DD/MM/AAAA'} onChange={(e) => setSettings((s) => ({ ...s, date_format: e.target.value }))}>
              {DATE_FORMATS.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
        </div>
        {canWrite && <button className="btn-primary" style={{ marginTop: 12 }} disabled={busy || !dirty} onClick={save}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>}
      </div>

      <div className="panel">
        <div className="panel-title">Información de la cuenta</div>
        {!summary ? <div className="activity-time">Cargando…</div> : (
          <>
            {summary.plan && (
              <div className="view-row"><span className="view-label">Plan</span><span className="view-val">
                {summary.plan.name} · {PLAN_STATUS[summary.plan.status] ?? summary.plan.status}
                {summary.plan.status === 'trialing' && summary.plan.trial_ends_at && ` hasta el ${new Date(summary.plan.trial_ends_at).toLocaleDateString('es-ES')}`}
              </span></div>
            )}
            <div className="view-row"><span className="view-label">Usuarios</span><span className="view-val">{formatNumber(summary.users)}{summary.invited ? ` · ${summary.invited} invitados` : ''}</span></div>
            <div className="view-row"><span className="view-label">Productos</span><span className="view-val">{formatNumber(summary.products)}</span></div>
            <div className="view-row"><span className="view-label">Atributos</span><span className="view-val">{formatNumber(summary.attributes)}</span></div>
            <div className="view-row"><span className="view-label">Categorías</span><span className="view-val">{formatNumber(summary.categories)}</span></div>
            <div className="view-row"><span className="view-label">Activos DAM</span><span className="view-val">{formatNumber(summary.assets)} · {formatBytes(summary.storage_bytes)}</span></div>
            <div className="view-row"><span className="view-label">Canales</span><span className="view-val">{formatNumber(summary.channels)}</span></div>
            <div className="view-row"><span className="view-label">Versión</span><span className="view-val"><code style={{ fontFamily: 'var(--font-dm-mono)', color: 'var(--accent)' }}>Lumify PIM v1.0</code></span></div>
          </>
        )}
      </div>
    </>
  );
}
