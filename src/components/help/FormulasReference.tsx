'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { useToast } from '@/hooks/useToast';
import { FUNCTIONS, type FunctionDoc } from '@/lib/formulas';
import { cn } from '@/lib/utils';

const CATEGORIES: FunctionDoc['category'][] = ['Texto', 'Lógica', 'Números', 'Fechas', 'Listas'];

/** Referencia de fórmulas generada desde el propio motor (siempre al día). */
export function FormulasReference() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<'all' | FunctionDoc['category']>('all');
  const t = q.trim().toLowerCase();
  const list = FUNCTIONS.filter((f) => (cat === 'all' || f.category === cat)
    && (!t || f.name.toLowerCase().includes(t) || f.description.toLowerCase().includes(t)));

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast('Copiado', text); } catch { /* sin portapapeles */ }
  }

  return (
    <div className="page" style={{ maxWidth: 980 }}>
      <ModulePageHeader icon="ƒ" iconBg="rgba(139,92,246,0.12)" title="Fórmulas disponibles"
        subtitle={<><Link href="/ayuda" style={{ color: 'var(--accent)' }}>Centro de ayuda</Link> · {FUNCTIONS.length} funciones para las reglas de Mapping</>} />

      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-title">Cómo se escriben</div>
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.8, color: 'var(--text-secondary)' }}>
          <li><strong>Campos</strong>: el código del atributo (<code>descripcion_corta</code>), <code>sku</code>, <code>nombre</code>, <code>categoria</code>, <code>categoria_codigo</code>, <code>estado</code> y <code>valor</code> (el campo origen de la regla). Traducciones con @: <code>descripcion_corta@EN</code>.</li>
          <li><strong>Textos</strong> entre comillas: <code>"texto"</code> o <code>&apos;texto&apos;</code>. <strong>Números</strong>: <code>12</code>, <code>3.5</code>.</li>
          <li><strong>Operadores</strong>: <code>+ - * /</code> (números), <code>&amp;</code> (unir textos), <code>= != &gt; &lt; &gt;= &lt;=</code> (comparar, sin distinguir mayúsculas).</li>
          <li>Las funciones se pueden anidar: <code>TRUNCATE(STRIP_HTML(descripcion_larga), 150, "…")</code>.</li>
        </ul>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <input className="mf-input" style={{ maxWidth: 280 }} placeholder="Buscar función…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className={cn('pdp-lang-option', cat === 'all' && 'active')} style={{ fontSize: 11 }} onClick={() => setCat('all')}>Todas</button>
        {CATEGORIES.map((c) => <button key={c} className={cn('pdp-lang-option', cat === c && 'active')} style={{ fontSize: 11 }} onClick={() => setCat(c)}>{c}</button>)}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {list.map((f) => (
          <div key={f.name} id={f.name} className="panel" style={{ padding: '12px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <code style={{ fontFamily: 'var(--font-dm-mono)', fontWeight: 600, color: '#8b5cf6' }}>{f.signature}</code>
              <span className="tag tag-gray" style={{ fontSize: 9 }}>{f.category}</span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 8 }}>{f.description}</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, flexWrap: 'wrap' }}>
              <code style={{ fontFamily: 'var(--font-dm-mono)', padding: '4px 8px', background: 'var(--bg-surface)', borderRadius: 6 }}>{f.example}</code>
              <span style={{ color: 'var(--text-muted)' }}>→</span>
              <code style={{ fontFamily: 'var(--font-dm-mono)', color: '#f59e0b' }}>{f.result}</code>
              <button className="mini-btn" style={{ marginLeft: 'auto' }} onClick={() => copy(f.example)}>Copiar ejemplo</button>
            </div>
          </div>
        ))}
        {!list.length && <div className="activity-time">Ninguna función coincide.</div>}
      </div>
    </div>
  );
}
