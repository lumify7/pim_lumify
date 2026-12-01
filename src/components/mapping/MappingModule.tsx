'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ProfileModal } from '@/components/mapping/ProfileModal';
import { RulesEditor } from '@/components/mapping/RulesEditor';
import { ReadinessPanel, TestPanel } from '@/components/mapping/ReadinessPanels';
import { useMapping, type MappingProfile } from '@/hooks/useMapping';
import { useToast } from '@/hooks/useToast';
import { formatNumber } from '@/lib/format';
import { TEMPLATES, checkProfile } from '@/lib/mapping';
import { cn } from '@/lib/utils';

export function MappingModule({ canWrite }: { canWrite: boolean }) {
  const toast = useToast();
  const m = useMapping();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tab, setTab] = useState<'rules' | 'readiness' | 'test'>('rules');
  const [modal, setModal] = useState<{ profile: MappingProfile | null } | null>(null);
  const [deleting, setDeleting] = useState<MappingProfile | null>(null);

  useEffect(() => {
    if (!activeId && m.profiles.length) setActiveId(m.profiles[0].id);
    if (activeId && !m.profiles.some((p) => p.id === activeId)) setActiveId(m.profiles[0]?.id ?? null);
  }, [m.profiles, activeId]);

  const active = m.profiles.find((p) => p.id === activeId) ?? null;
  const stats = useMemo(() => {
    let rules = 0; let conflicts = 0; let ready = 0; let total = 0;
    for (const p of m.profiles) {
      rules += Object.values(p.rules).filter((r) => r.mode !== 'none').length;
      conflicts += checkProfile(p.target_fields, p.rules, m.knownFields).length;
      ready += p.last_ready ?? 0; total += p.last_total ?? 0;
    }
    return { rules, conflicts, pct: total ? Math.round((ready / total) * 100) : null };
  }, [m.profiles, m.knownFields]);

  const channelName = (id: string | null) => m.channels.find((c) => c.id === id)?.name;

  return (
    <div className={cn('page', !canWrite && 'pim-readonly')}>
      <ModulePageHeader icon="⇌" iconBg="rgba(251,191,36,0.12)" title="Mapping & Readiness"
        subtitle="Prepara tus productos para cada canal: campos, transformaciones y qué está listo"
        actions={
          <>
            <span className="pim-readonly-badge">👁 Solo lectura</span>
            <Link className="btn-secondary" href="/ayuda/mapping">? Cómo funciona</Link>
            {canWrite && <button className="btn-primary" onClick={() => setModal({ profile: null })}>+ Nueva configuración</button>}
          </>
        } />

      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: '#f59e0b' }}>{formatNumber(m.profiles.length)}</div><div className="stat-chip-lbl">Perfiles</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{formatNumber(stats.rules)}</div><div className="stat-chip-lbl">Reglas activas</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{stats.pct === null ? '—' : `${stats.pct}%`}</div><div className="stat-chip-lbl">Productos listos</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: stats.conflicts ? 'var(--warning)' : 'var(--text-muted)' }}>{formatNumber(stats.conflicts)}</div><div className="stat-chip-lbl">Avisos de configuración</div></div>
      </div>

      {m.error && <div className="mf-error" style={{ marginBottom: 12 }}>{m.error}</div>}

      {m.loading ? <div className="activity-time">Cargando…</div> : !m.profiles.length ? (
        <div className="panel" style={{ textAlign: 'center', padding: 32 }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}>⇌</div>
          <div style={{ fontWeight: 500, marginBottom: 6 }}>Aún no hay configuraciones de readiness</div>
          <div className="activity-time" style={{ maxWidth: 560, margin: '0 auto 14px' }}>
            Elige un canal (Shopify, Google, Amazon…) o crea una configuración libre: defines qué campos pide el destino, cómo se rellenan desde el PIM y ves qué productos están listos.
          </div>
          {canWrite && <button className="btn-primary" onClick={() => setModal({ profile: null })}>+ Crear la primera</button>}
        </div>
      ) : (
        <div className="map-layout">
          <aside className="map-sidebar">
            <div className="map-sidebar-title">Perfiles de readiness</div>
            {m.profiles.map((p) => {
              const pct = p.last_total ? Math.round(((p.last_ready ?? 0) / p.last_total) * 100) : null;
              return (
                <div key={p.id} role="button" tabIndex={0} className={cn('map-profile-item', p.id === activeId && 'active')}
                  onClick={() => setActiveId(p.id)} onKeyDown={(e) => e.key === 'Enter' && setActiveId(p.id)} style={{ opacity: p.is_active ? 1 : 0.55 }}>
                  <span>{TEMPLATES[p.template]?.icon}</span>
                  <span className="map-profile-name">{p.name}<div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{channelName(p.channel_id) ?? TEMPLATES[p.template]?.label}</div></span>
                  <span className="map-profile-count" style={{ color: pct === null ? undefined : pct >= 90 ? 'var(--success)' : pct >= 50 ? 'var(--warning)' : 'var(--danger)' }}>{pct === null ? '—' : `${pct}%`}</span>
                </div>
              );
            })}
          </aside>

          {active && (
            <section className="map-main">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 16, fontWeight: 600 }}>{active.name}</div>
                  <div className="activity-time">
                    {TEMPLATES[active.template]?.label}{channelName(active.channel_id) ? ` · canal ${channelName(active.channel_id)}` : ' · sin canal'}
                    {' · '}{active.locale ?? m.locales[0]}{active.category_id ? ` · ${m.categories.find((c) => c.id === active.category_id)?.name ?? ''}` : ' · todo el catálogo'}
                    {active.only_published && ' · solo publicados'}
                    {active.block_publish && <span className="tag tag-amber" style={{ marginLeft: 6, fontSize: 9 }}>Bloquea publicar no listos</span>}
                  </div>
                </div>
                {canWrite && <button className="mini-btn" onClick={() => setModal({ profile: active })}>⚙ Ajustes</button>}
                {canWrite && <button className="mini-btn" onClick={() => setDeleting(active)}>🗑</button>}
              </div>
              <div className="map-tabs">
                <button className={cn('map-tab', tab === 'rules' && 'active')} onClick={() => setTab('rules')}>Reglas ({active.target_fields.length})</button>
                <button className={cn('map-tab', tab === 'readiness' && 'active')} onClick={() => setTab('readiness')}>Readiness</button>
                <button className={cn('map-tab', tab === 'test' && 'active')} onClick={() => setTab('test')}>▷ Probar</button>
              </div>
              {tab === 'rules' && (
                <RulesEditor key={`${active.id}:${active.updated_at}`} fields={active.target_fields} rules={active.rules}
                  sourceFields={m.sourceFields} knownFields={m.knownFields} canWrite={canWrite}
                  onSave={async (target_fields, rules) => {
                    const { id: _i, last_run_at: _a, last_ready: _b, last_total: _c, updated_at: _d, ...rest } = active;
                    return (await m.saveProfile({ ...rest, target_fields, rules }, active.id)).error;
                  }} />
              )}
              {tab === 'readiness' && <ReadinessPanel profile={active} canWrite={canWrite} run={m.runReadiness} fetchProducts={m.fetchProducts} />}
              {tab === 'test' && <TestPanel profile={active} fetchProducts={m.fetchProducts} />}
            </section>
          )}
        </div>
      )}

      <ProfileModal open={Boolean(modal)} profile={modal?.profile ?? null} channels={m.channels} categories={m.categories}
        locales={m.locales} attributes={m.attributes} onClose={() => setModal(null)}
        onSave={async (input, id) => {
          const res = await m.saveProfile(input, id);
          if (!res.error) {
            toast(id ? 'Perfil actualizado' : 'Perfil creado', id ? input.name : 'Revisa las reglas propuestas y calcula la readiness.');
            if (!id && res.id) { setActiveId(res.id); setTab('rules'); }
          }
          return res;
        }} />

      <ConfirmDialog open={Boolean(deleting)} title={`Eliminar «${deleting?.name}»`}
        message="Se borrarán sus reglas y resultados de readiness. Los productos no se modifican."
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          const err = await m.deleteProfile(deleting.id);
          if (err) toast('No se ha podido eliminar', err, 'error'); else toast('Perfil eliminado', deleting.name);
          setDeleting(null);
        }} />
    </div>
  );
}
