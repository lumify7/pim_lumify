'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useToast } from '@/hooks/useToast';
import type { ExportProduct, IoLog } from '@/hooks/useImportExport';
import type { Attribute, AttributeGroup } from '@/lib/attributes';
import type { Category, CategoryTree } from '@/lib/categories';
import { depthFirst, descendantIds } from '@/lib/categories';
import { downloadCsv, toCsv } from '@/lib/csv';
import { formatNumber } from '@/lib/format';
import { localeName } from '@/lib/locales';
import { buildTemplateColumns, formatCell, slug, templateInstructions } from '@/lib/importExport';
import { cn } from '@/lib/utils';

type Step = 1 | 2 | 3;
const NO_GROUP = '__none';

export function ExportWizard({
  trees, categories, productCounts, groups, attributes, locales, canWrite, fetchProducts, logOperation,
}: {
  trees: CategoryTree[];
  categories: Category[];
  productCounts: Record<string, number>;
  groups: AttributeGroup[];
  attributes: Attribute[];
  locales: string[];
  canWrite: boolean;
  fetchProducts: (categoryIds: string[]) => Promise<ExportProduct[]>;
  logOperation: (e: { type: IoLog['type']; file_name: string; status: IoLog['status']; rows_processed: number; rows_ok: number; rows_error: number }) => Promise<void>;
}) {
  const toast = useToast();
  const primary = locales[0];
  const [step, setStep] = useState<Step>(1);
  const [treeId, setTreeId] = useState<string | null>(null);
  const [catId, setCatId] = useState<string | null>(null);
  const activeAttrs = useMemo(() => attributes.filter((a) => a.status === 'active'), [attributes]);
  const groupOptions = useMemo(() => {
    const list = groups.filter((g) => activeAttrs.some((a) => a.group_id === g.id)).map((g) => ({ id: g.id, name: g.name }));
    if (activeAttrs.some((a) => !a.group_id)) list.push({ id: NO_GROUP, name: 'Sin grupo' });
    return list;
  }, [groups, activeAttrs]);
  const [selectedGroups, setSelectedGroups] = useState<Set<string> | null>(null); // null = todos
  const [extraLocales, setExtraLocales] = useState<Set<string>>(new Set());
  const [withProducts, setWithProducts] = useState(false);
  const [busy, setBusy] = useState(false);

  const tree = trees.find((t) => t.id === treeId);
  const category = categories.find((c) => c.id === catId);
  const roots = categories.filter((c) => c.tree_id === treeId && !c.parent_id);
  const subtree = (id: string) => [id, ...Array.from(descendantIds(categories, id))];
  const subtreeProducts = (id: string) => subtree(id).reduce((s, cid) => s + (productCounts[cid] ?? 0), 0);

  const groupsOn = selectedGroups ?? new Set(groupOptions.map((g) => g.id));
  const chosenAttrs = activeAttrs.filter((a) => groupsOn.has(a.group_id ?? NO_GROUP));
  const columns = buildTemplateColumns(chosenAttrs, [primary, ...locales.filter((l) => extraLocales.has(l))], primary);

  function toggleGroup(id: string) {
    const next = new Set(groupsOn);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedGroups(next);
  }

  async function download() {
    if (!tree || !category) return;
    setBusy(true);
    try {
      const ids = subtree(category.id);
      const validCats = depthFirst(categories.filter((c) => ids.includes(c.id)));
      const comments = [
        [templateInstructions(primary)],
        [`# Categorías válidas en esta plantilla: ${validCats.slice(0, 60).map((c) => `${c.code} = ${c.name}`).join(', ')}${validCats.length > 60 ? ', …' : ''}`],
      ];
      let rows: string[][] = [];
      if (withProducts) {
        const products = await fetchProducts(ids);
        const catById = new Map(categories.map((c) => [c.id, c]));
        rows = products.map((p) => columns.map((col) => {
          switch (col.key) {
            case 'sku': return p.sku;
            case 'nombre': return p.name;
            case 'categoria_codigo': return catById.get(p.category_id ?? '')?.code ?? '';
            case 'categoria_nombre': return catById.get(p.category_id ?? '')?.name ?? '';
            case 'estado': return p.status;
            default: {
              const a = col.attribute!;
              return formatCell(a, p.values[`${a.id}|${a.is_localizable ? col.locale : ''}`]);
            }
          }
        }));
      }
      const fname = `${withProducts ? 'productos' : 'plantilla'}-${slug(tree.name)}-${slug(category.code)}.csv`;
      downloadCsv(fname, toCsv(columns.map((c) => c.header), [...comments, ...rows]));
      if (canWrite) {
        await logOperation({
          type: withProducts ? 'export' : 'template', file_name: fname, status: 'completed',
          rows_processed: rows.length, rows_ok: rows.length, rows_error: 0,
        });
      }
      toast(withProducts ? 'Exportación lista' : 'Plantilla descargada',
        withProducts ? `${formatNumber(rows.length)} producto(s) en ${fname}. Edítalo e impórtalo para actualizar.` : `${fname} lista para rellenar e importar.`);
    } catch (e) {
      toast('No se ha podido exportar', (e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  if (!trees.length) {
    return (
      <div className="ie-section">
        <div className="activity-time" style={{ padding: '12px 0' }}>
          Aún no hay árboles de categorías. Crea al menos una categoría en <Link href="/categorias" style={{ color: 'var(--accent)' }}>Categorías</Link> para generar plantillas.
        </div>
      </div>
    );
  }

  const stepCls = (n: Step) => cn('ie-step', n < step && 'done', n === step && 'active');

  return (
    <>
      <div className="ie-steps">
        <div className={stepCls(1)}><div className="ie-step-num">{step > 1 ? '✓' : 1}</div><div className="ie-step-label">Árbol de categorías</div></div>
        <div className={cn('ie-step-line', step > 1 && 'done')} />
        <div className={stepCls(2)}><div className="ie-step-num">{step > 2 ? '✓' : 2}</div><div className="ie-step-label">Categoría N1</div></div>
        <div className={cn('ie-step-line', step > 2 && 'done')} />
        <div className={stepCls(3)}><div className="ie-step-num">3</div><div className="ie-step-label">Configurar plantilla</div></div>
      </div>

      {step === 1 && (
        <div className="ie-section">
          <div className="ie-section-title">Árbol de categorías</div>
          <div className="ie-tree-grid">
            {trees.map((t) => (
              <button key={t.id} className={cn('ie-tree-pill', t.id === treeId && 'selected')}
                onClick={() => { setTreeId(t.id); setCatId(null); setStep(2); }}>{t.name}</button>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="ie-section">
          <div className="ie-section-title">Categoría N1 <span>· {tree?.name}</span></div>
          {roots.length ? (
            <div className="ie-cat-grid">
              {roots.map((c) => (
                <div key={c.id} className={cn('ie-cat-card', c.id === catId && 'selected')} role="button" tabIndex={0}
                  onClick={() => { setCatId(c.id); setStep(3); }}
                  onKeyDown={(e) => e.key === 'Enter' && (setCatId(c.id), setStep(3))}>
                  <div className="ie-cat-card-name">{c.name}</div>
                  <div className="ie-cat-card-meta">
                    <code style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 10 }}>{c.code}</code>
                    {' · '}{descendantIds(categories, c.id).size} subcats · {formatNumber(subtreeProducts(c.id))} prods
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No hay categorías N1 en este árbol.</div>
          )}
          <button className="btn-secondary" style={{ marginTop: 12, fontSize: 12 }} onClick={() => setStep(1)}>← Volver</button>
        </div>
      )}

      {step === 3 && category && (
        <div className="ie-section">
          <div className="ie-section-title">Grupos de atributos a incluir <span>· {category.name}</span></div>
          <div className="ie-group-grid">
            <label className="ie-group-chip locked"><input type="checkbox" checked disabled /> Datos básicos</label>
            {groupOptions.map((g) => (
              <label key={g.id} className="ie-group-chip">
                <input type="checkbox" checked={groupsOn.has(g.id)} onChange={() => toggleGroup(g.id)} /> {g.name}
              </label>
            ))}
          </div>

          {locales.length > 1 && (
            <div style={{ marginTop: 16 }}>
              <div className="ie-section-title">Traducciones a incluir <span>· columnas extra para campos traducibles</span></div>
              <div className="ie-group-grid">
                <label className="ie-group-chip locked"><input type="checkbox" checked disabled /> {primary} · {localeName(primary)}</label>
                {locales.slice(1).map((l) => (
                  <label key={l} className="ie-group-chip">
                    <input type="checkbox" checked={extraLocales.has(l)} onChange={() => {
                      const next = new Set(extraLocales);
                      if (next.has(l)) next.delete(l); else next.add(l);
                      setExtraLocales(next);
                    }} /> {l} · {localeName(l)}
                  </label>
                ))}
              </div>
            </div>
          )}

          <label className="mf-checkbox" style={{ marginTop: 16, width: 'fit-content' }}>
            <input type="checkbox" checked={withProducts} onChange={(e) => setWithProducts(e.target.checked)} />
            Incluir los productos existentes de esta categoría y sus subcategorías ({formatNumber(subtreeProducts(category.id))}) para editarlos y reimportarlos
          </label>

          <div style={{ marginTop: 18, marginBottom: 10 }}>
            <div className="ie-section-title">Vista previa de columnas <span>· {columns.length}</span></div>
            <div className="ie-cols-preview">
              {columns.map((c) => (
                <span key={c.key} className={cn('ie-col-chip', c.required ? 'ie-col-required' : 'ie-col-optional')}>
                  {c.required ? '★ ' : ''}{c.key}
                </span>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 8, fontSize: 11, color: 'var(--text-muted)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: 'var(--success)' }} /> Campo requerido</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', background: 'var(--border)' }} /> Campo opcional</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <button className="btn-secondary" style={{ fontSize: 12 }} onClick={() => setStep(2)}>← Volver</button>
            <button className="btn-primary" onClick={download} disabled={busy}>
              {busy ? 'Preparando…' : withProducts ? '↓ Exportar productos CSV' : '↓ Descargar plantilla CSV'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
