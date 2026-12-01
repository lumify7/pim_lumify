'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ProductPicker } from '@/components/dam/DamParts';
import { ScoreRing } from '@/components/products/ScoreRing';
import { createClient } from '@/lib/supabase/client';
import { useProductSearch } from '@/hooks/useProductSearch';
import { useToast } from '@/hooks/useToast';
import type { MappingProfile } from '@/hooks/useMapping';
import type { ProductRef } from '@/hooks/useDam';
import { downloadCsv, toCsv } from '@/lib/csv';
import { formatNumber, timeAgo } from '@/lib/format';
import { toText } from '@/lib/formulas';
import { evaluateProduct, productContext, type MappingProduct, type ProductReadiness } from '@/lib/mapping';
import { slug } from '@/lib/importExport';

type StoredRow = { product_id: string; ready: boolean; issues: { field: string; message: string }[]; product: { sku: string; name: string } | null };

/** Pestaña Readiness: calcular, resumen por campo, productos no listos y exportación transformada. */
export function ReadinessPanel({
  profile, canWrite, run, fetchProducts,
}: {
  profile: MappingProfile;
  canWrite: boolean;
  run: (p: MappingProfile, onProgress?: (d: number, t: number) => void) => Promise<{ products: MappingProduct[]; results: ProductReadiness[] }>;
  fetchProducts: (p: MappingProfile) => Promise<MappingProduct[]>;
}) {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const [rows, setRows] = useState<StoredRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('mapping_readiness').select('product_id, ready, issues, product:products(sku, name)')
      .eq('profile_id', profile.id).eq('ready', false).limit(1000);
    setRows((data ?? []) as unknown as StoredRow[]);
  }, [supabase, profile.id]);

  useEffect(() => {
    load();
  }, [load, profile.last_run_at]);

  async function calculate() {
    setBusy('Calculando…');
    try {
      const { results } = await run(profile, (d, t) => setBusy(`Guardando ${formatNumber(d)} / ${formatNumber(t)}…`));
      const ready = results.filter((r) => r.ready).length;
      toast('Readiness calculada', `${formatNumber(ready)} de ${formatNumber(results.length)} productos listos.`);
    } catch (e) {
      toast('No se ha podido calcular', (e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function exportCsv(onlyReady: boolean) {
    setBusy('Preparando exportación…');
    try {
      const products = await fetchProducts(profile);
      const results = products.map((p) => evaluateProduct(profile.target_fields, profile.rules, p)).filter((r) => !onlyReady || r.ready);
      const csv = toCsv(profile.target_fields.map((f) => f.key), results.map((r) => r.fields.map((f) => (Array.isArray(f.value) ? f.value.map(toText).join('|') : toText(f.value)))));
      downloadCsv(`${slug(profile.name)}-${new Date().toISOString().slice(0, 10)}.csv`, csv);
      toast('Exportación lista', `${formatNumber(results.length)} producto(s) con el formato del destino.`);
    } catch (e) {
      toast('No se ha podido exportar', (e as Error).message, 'error');
    } finally {
      setBusy(null);
    }
  }

  const pct = profile.last_total ? Math.round(((profile.last_ready ?? 0) / profile.last_total) * 100) : 0;
  const byField = new Map<string, number>();
  rows.forEach((r) => r.issues.forEach((i) => byField.set(i.field, (byField.get(i.field) ?? 0) + 1)));
  const top = Array.from(byField.entries()).sort((a, b) => b[1] - a[1]);
  const t = search.trim().toLowerCase();
  const shown = rows.filter((r) => !t || r.product?.sku.toLowerCase().includes(t) || r.product?.name.toLowerCase().includes(t)
    || r.issues.some((i) => i.field.toLowerCase().includes(t)));

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
        {canWrite && <button className="btn-primary" disabled={Boolean(busy)} onClick={calculate}>{busy ?? '↻ Calcular readiness'}</button>}
        <button className="btn-secondary" disabled={Boolean(busy)} onClick={() => exportCsv(true)}>↓ Exportar listos</button>
        <button className="btn-secondary" disabled={Boolean(busy)} onClick={() => exportCsv(false)}>↓ Exportar todos</button>
        <span className="mf-hint" style={{ marginLeft: 'auto' }}>
          {profile.last_run_at ? `Último cálculo ${timeAgo(profile.last_run_at).toLowerCase()}. Al editar un producto su resultado se marca como pendiente.` : 'Aún no se ha calculado.'}
        </span>
      </div>

      {profile.last_total != null && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 280px) 1fr', gap: 16, marginBottom: 16 }}>
          <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{ transform: "scale(2)", transformOrigin: "left center", width: 72 }}><ScoreRing score={pct} title="Productos listos" /></div>
            <div>
              <div style={{ fontSize: 22, fontWeight: 600 }}>{formatNumber(profile.last_ready ?? 0)} <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>/ {formatNumber(profile.last_total)}</span></div>
              <div className="activity-time">productos listos</div>
            </div>
          </div>
          <div className="panel">
            <div className="panel-title">Campos que más fallan</div>
            {!top.length ? <div className="activity-time">{rows.length ? '' : '🎉 Todos los productos calculados están listos.'}</div> : top.slice(0, 6).map(([field, n]) => (
              <div key={field} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, marginBottom: 6 }}>
                <code style={{ width: 170, fontFamily: 'var(--font-dm-mono)' }}>{field}</code>
                <div style={{ flex: 1, height: 6, background: 'var(--border)', borderRadius: 3 }}>
                  <div style={{ height: '100%', width: `${Math.round((n / rows.length) * 100)}%`, background: 'var(--danger)', borderRadius: 3 }} />
                </div>
                <span style={{ width: 60, textAlign: 'right', color: 'var(--text-muted)' }}>{formatNumber(n)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
            <div className="panel-title" style={{ margin: 0 }}>Productos no listos · {formatNumber(rows.length)}{rows.length === 1000 ? '+' : ''}</div>
            <input className="mf-input" style={{ maxWidth: 260, marginLeft: 'auto' }} placeholder="Buscar SKU, nombre o campo…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div style={{ border: '1px solid var(--border)', borderRadius: 8, maxHeight: 420, overflowY: 'auto' }}>
            {shown.slice(0, 300).map((r) => (
              <div key={r.product_id} style={{ display: 'grid', gridTemplateColumns: '140px 1fr 2fr 70px', gap: 10, padding: '8px 12px', borderBottom: '1px solid var(--border)', fontSize: 12, alignItems: 'start' }}>
                <code style={{ fontFamily: 'var(--font-dm-mono)', color: 'var(--accent)' }}>{r.product?.sku}</code>
                <span>{r.product?.name}</span>
                <span>{r.issues.map((i) => <div key={i.field}><code style={{ fontFamily: 'var(--font-dm-mono)' }}>{i.field}</code>: <span className="ie-error-text">{i.message}</span></div>)}</span>
                <Link className="mini-btn" href={`/productos?abrir=${r.product_id}`}>Corregir</Link>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Pestaña Probar: datos del PIM frente al resultado transformado, campo a campo. */
export function TestPanel({ profile, fetchProducts }: { profile: MappingProfile; fetchProducts: (p: MappingProfile, ids?: string[]) => Promise<MappingProduct[]> }) {
  const search = useProductSearch();
  const toast = useToast();
  const [picked, setPicked] = useState<ProductRef[]>([]);
  const [product, setProduct] = useState<MappingProduct | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(list: ProductRef[]) {
    setPicked(list.slice(-1));
    const p = list[list.length - 1];
    if (!p) return setProduct(null);
    setBusy(true);
    try {
      const [res] = await fetchProducts({ ...profile, category_id: null, only_published: false }, [p.id]);
      setProduct(res ?? null);
    } catch (e) {
      toast('No se ha podido cargar el producto', (e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const result = product ? evaluateProduct(profile.target_fields, profile.rules, product) : null;
  const ctx = product ? productContext(product) : {};
  const used = new Set(Object.values(profile.rules).map((r) => r.source).filter(Boolean) as string[]);

  return (
    <div>
      <div style={{ maxWidth: 520, marginBottom: 14 }}>
        <ProductPicker selected={picked} onChange={run} search={search} disabled={busy} />
        <div className="mf-hint" style={{ marginTop: 6 }}>Elige un producto para ver cómo quedaría en el destino con las reglas guardadas.</div>
      </div>
      {result && product && (
        <div className="map-test-grid">
          <div className="map-test-panel">
            <div className="map-test-title">Datos de origen (PIM)</div>
            {Object.entries(ctx).filter(([k, v]) => v !== null && v !== undefined && (used.has(k) || ['sku', 'nombre', 'categoria'].includes(k))).map(([k, v]) => (
              <div className="map-test-row" key={k}><span className="map-test-field">{k}</span><span className="map-test-val">{Array.isArray(v) ? v.map(toText).join(', ') : toText(v)}</span></div>
            ))}
          </div>
          <div className="map-test-panel">
            <div className="map-test-title">Resultado tras mapeo · {result.ready ? <span style={{ color: 'var(--success)' }}>✓ Listo</span> : <span style={{ color: 'var(--danger)' }}>{result.issues.length} problema(s)</span>}</div>
            {result.fields.map((f) => (
              <div className="map-test-row" key={f.key}>
                <span className="map-test-field">{f.key}</span>
                <span className="map-test-out" style={{ wordBreak: 'break-word' }}>{Array.isArray(f.value) ? f.value.map(toText).join(', ') : toText(f.value) || <span style={{ color: 'var(--text-muted)' }}>—</span>}
                  {f.issue && <div className="ie-error-text" style={{ fontFamily: 'var(--font-dm-sans)' }}>{f.issue}</div>}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
