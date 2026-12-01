'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { searchDocs } from '@/lib/docs';
import { FUNCTIONS } from '@/lib/formulas';

/** Portada del Centro de ayuda: buscador, guías, fórmulas y soporte. */
export function HelpHome({ openTickets }: { openTickets: number }) {
  const [q, setQ] = useState('');
  const docs = searchDocs(q);
  const fnHits = q.trim() ? FUNCTIONS.filter((f) => f.name.toLowerCase().includes(q.trim().toLowerCase()) || f.description.toLowerCase().includes(q.trim().toLowerCase())) : [];

  return (
    <div className="page">
      <ModulePageHeader icon="?" iconBg="rgba(99,102,241,0.12)" title="Centro de ayuda" subtitle="Documentación, guías y soporte de Lumify PIM" />

      <input className="pdp-search-textarea" style={{ height: 44, fontSize: 15, marginBottom: 18 }} placeholder="Buscar en la ayuda: «importar», «feed», «TRUNCATE»…"
        value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar en la ayuda" autoFocus />

      {!q && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginBottom: 24 }}>
          <Link href="/ayuda/primeros-pasos" className="ie-cat-card" style={{ color: 'inherit' }}>
            <div className="ie-cat-card-name">🚀 Primeros pasos</div><div className="ie-cat-card-meta">De cero a tu primer canal publicado.</div>
          </Link>
          <Link href="/ayuda/mapping" className="ie-cat-card" style={{ color: 'inherit' }}>
            <div className="ie-cat-card-name">⇌ Guía de Mapping</div><div className="ie-cat-card-meta">Readiness, reglas y transformaciones.</div>
          </Link>
          <Link href="/ayuda/formulas" className="ie-cat-card" style={{ color: 'inherit' }}>
            <div className="ie-cat-card-name">ƒ Fórmulas disponibles</div><div className="ie-cat-card-meta">{FUNCTIONS.length} funciones con ejemplos.</div>
          </Link>
          <Link href="/ayuda/soporte" className="ie-cat-card" style={{ color: 'inherit', borderColor: 'rgba(245,158,11,0.4)' }}>
            <div className="ie-cat-card-name">🎧 Contactar con soporte</div>
            <div className="ie-cat-card-meta">{openTickets ? `${openTickets} ticket(s) abiertos de tu empresa` : 'Abre un ticket y sigue su estado.'}</div>
          </Link>
        </div>
      )}

      <div className="panel-title">{q ? `Resultados en la documentación · ${docs.length}` : 'Documentación por módulo'}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10, marginBottom: 20 }}>
        {docs.map((d) => (
          <Link key={d.slug} href={`/ayuda/${d.slug}`} className="ie-cat-card" style={{ color: 'inherit' }}>
            <div className="ie-cat-card-name">{d.icon} {d.title}</div>
            <div className="ie-cat-card-meta">{d.summary}</div>
          </Link>
        ))}
        {!docs.length && <div className="activity-time">Sin resultados en la documentación.</div>}
      </div>

      {fnHits.length > 0 && (
        <>
          <div className="panel-title">Fórmulas · {fnHits.length}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 20 }}>
            {fnHits.map((f) => <Link key={f.name} href={`/ayuda/formulas#${f.name}`} className="map-fn-chip" title={f.description}>{f.name}</Link>)}
          </div>
        </>
      )}

      {q && (
        <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ flex: 1 }}>¿No encuentras lo que buscas?</span>
          <Link className="btn-primary" href="/ayuda/soporte?nuevo=1">🎧 Contactar con soporte</Link>
        </div>
      )}
    </div>
  );
}
