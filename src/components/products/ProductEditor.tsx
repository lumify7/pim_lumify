'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useProductEditor, valueKey } from '@/hooks/useProductEditor';
import { useToast } from '@/hooks/useToast';
import { LocaleSwitcher } from '@/components/products/LocaleSwitcher';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { orgLocales } from '@/lib/locales';
import type { Json } from '@/lib/types/database';
import { attributeLabel, optionLabel, type Attribute } from '@/lib/attributes';
import type { CategoryOption } from '@/hooks/useProducts';
import {
  PRODUCT_STATUSES, completenessColor, displayValue, inputToValue, scoreColor, valueToInput,
  type ProductStatus,
} from '@/lib/products';
import { timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

const ASSET_TYPES = [
  { type: 'image', label: 'Imágenes', icon: '🖼' },
  { type: 'video', label: 'Vídeos', icon: '🎬' },
  { type: 'pdf', label: 'Documentos PDF', icon: '📄' },
  { type: 'doc', label: 'Otros documentos', icon: '📎' },
];

const STATUS_LABEL: Record<string, string> = { published: 'Publicado', draft: 'Borrador', incomplete: 'Incompleto' };

type Tab = string; // 'ficha' | 'grp:<id>' | 'dam' | 'compliance' | 'timeline'

export function ProductEditor({
  productId, categories, canWrite, onClose, onChanged,
}: {
  productId: string | null;
  categories: CategoryOption[];
  canWrite: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const { product, attributes, groups, values, compliance, regulations, history, assets, loading, error, save, setStatus } =
    useProductEditor(productId);

  const [tab, setTab] = useState<Tab>('ficha');
  const primary = orgLocales(useCurrentUser().organization.locales)[0];
  const [locale, setLocale] = useState(primary);
  // Idiomas configurados que el usuario ha añadido a esta ficha (aún sin contenido)
  const [extraLocales, setExtraLocales] = useState<string[]>([]);
  const [base, setBase] = useState<{ sku: string; name: string; category_id: string | null }>({ sku: '', name: '', category_id: null });
  const [changes, setChanges] = useState<Record<string, Json | null>>({});
  // Texto tal cual lo escribe el usuario (sin recortar) para que los espacios no se pierdan
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (product) setBase({ sku: product.sku, name: product.name, category_id: product.category_id });
    setChanges({});
    setDrafts({});
  }, [product]);

  useEffect(() => {
    if (productId) setTab('ficha');
    setLocale(primary);
    setExtraLocales([]);
  }, [productId, primary]);

  // Idiomas visibles en la ficha: el principal, los que ya tienen contenido y los añadidos
  const shownLocales = useMemo(() => {
    const withContent = Object.keys(values).map((k) => k.split('|')[1]).filter(Boolean);
    return Array.from(new Set([primary, ...withContent, ...extraLocales]));
  }, [values, primary, extraLocales]);

  const baseDirty = Boolean(product && (base.sku !== product.sku || base.name !== product.name || base.category_id !== product.category_id));
  const dirty = baseDirty || Object.keys(changes).length > 0;

  // Grupos con atributos activos (en el orden de los grupos), y "Sin grupo" al final
  const groupTabs = useMemo(() => {
    const list = groups
      .map((g) => ({ id: g.id, name: g.name, attrs: attributes.filter((a) => a.group_id === g.id) }))
      .filter((g) => g.attrs.length);
    const ungrouped = attributes.filter((a) => !a.group_id);
    if (ungrouped.length) list.push({ id: 'none', name: 'Sin grupo', attrs: ungrouped });
    return list;
  }, [groups, attributes]);

  const keyFor = (a: Attribute) => valueKey(a.id, a.is_localizable ? locale : '');
  const current = (a: Attribute): Json | undefined => {
    const k = keyFor(a);
    if (k in changes) return changes[k] ?? undefined;
    return values[k];
  };
  const isFilled = (a: Attribute) => {
    const v = current(a);
    return v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);
  };

  function setValue(a: Attribute, input: string | boolean | string[]) {
    const k = keyFor(a);
    if (typeof input === 'string') setDrafts((d) => ({ ...d, [k]: input }));
    const next = inputToValue(a, input);
    const original = values[k] ?? null;
    setChanges((c) => {
      const copy = { ...c };
      if (JSON.stringify(next) === JSON.stringify(original)) delete copy[k];
      else copy[k] = next;
      return copy;
    });
  }

  function close() {
    if (dirty && !window.confirm('Hay cambios sin guardar. ¿Cerrar sin guardar?')) return;
    onClose();
  }

  async function handleSave() {
    if (!product) return;
    if (!base.sku.trim() || !base.name.trim()) return toast('Campos requeridos', 'El SKU y el nombre no pueden estar vacíos.', 'error');
    setSaving(true);
    const patch: Record<string, unknown> = {};
    if (base.sku !== product.sku) patch.sku = base.sku.trim();
    if (base.name !== product.name) patch.name = base.name.trim();
    if (base.category_id !== product.category_id) patch.category_id = base.category_id;
    const err = await save(patch, changes);
    setSaving(false);
    if (err) return toast('No se han podido guardar los cambios', err, 'error');
    toast('Cambios guardados', `Ficha de ${base.sku} actualizada.`);
    onChanged();
  }

  async function handleStatus(status: ProductStatus) {
    if (!product || status === product.status) return;
    const err = await setStatus(status);
    if (err) return toast('No se ha podido cambiar el estado', err, 'error');
    toast('Estado actualizado', `${product.sku} → ${STATUS_LABEL[status]}`);
    onChanged();
  }

  const errors = compliance?.issues.filter((i) => i.severity === 'error') ?? [];
  const warnings = compliance?.issues.filter((i) => i.severity === 'warning') ?? [];
  const score = compliance?.score ?? 100;
  const groupOfField = (code?: string) => {
    const a = attributes.find((x) => x.code === code);
    return a ? (a.group_id ?? 'none') : null;
  };

  // Se llama como función (no como componente) para no perder el foco al escribir
  function renderField(a: Attribute) {
    const v = current(a);
    const k = keyFor(a);
    const input = typeof valueToInput(a, v) === 'string' && k in drafts ? drafts[k] : valueToInput(a, v);
    const ro = !canWrite;
    const id = `pe-attr-${a.code}`;
    let control: React.ReactNode;
    if (a.type === 'boolean') {
      control = (
        <label className="mf-checkbox" style={{ width: 'fit-content' }}>
          <input type="checkbox" id={id} checked={input === true} disabled={ro} onChange={(e) => setValue(a, e.target.checked)} /> {attributeLabel(a, locale)}
        </label>
      );
    } else if (a.type === 'text_multiline') {
      control = <textarea className="mf-textarea" id={id} style={{ minHeight: 80 }} readOnly={ro}
        value={input as string} onChange={(e) => setValue(a, e.target.value)} />;
    } else if (a.type === 'select') {
      control = (
        <select className="mf-select" id={id} disabled={ro} value={input as string} onChange={(e) => setValue(a, e.target.value)}>
          <option value="">—</option>
          {a.options.map((o) => <option key={o.value} value={o.value}>{optionLabel(o, locale)}</option>)}
        </select>
      );
    } else if (a.type === 'multiselect') {
      const sel = input as string[];
      control = (
        <div className="mf-channel-list">
          {a.options.map((o) => (
            <span key={o.value} className={sel.includes(o.value) ? 'mf-channel-chip selected' : 'mf-channel-chip'}
              onClick={() => !ro && setValue(a, sel.includes(o.value) ? sel.filter((x) => x !== o.value) : [...sel, o.value])}>
              {optionLabel(o, locale)}
            </span>
          ))}
          {!a.options.length && <span className="mf-hint">Este atributo no tiene opciones definidas.</span>}
        </div>
      );
    } else {
      const type = a.type === 'decimal' || a.type === 'integer' ? 'number' : a.type === 'date' ? 'date' : a.type === 'url' ? 'url' : 'text';
      control = <input className="mf-input" id={id} type={type} step={a.type === 'decimal' ? 'any' : undefined} readOnly={ro}
        placeholder={a.type === 'image' ? 'Nombre o ruta del activo DAM' : undefined}
        value={input as string} onChange={(e) => setValue(a, e.target.value)} />;
    }
    return (
      <div className={cn('pf-row', a.is_required && 'pf-required')} key={a.id}>
        <div className="pf-label-row">
          <label className="pf-label" htmlFor={id} style={{ flex: 'none' }}>{attributeLabel(a, locale)}</label>
          {a.is_required && <><span className="pf-req-star">★</span><span className="pf-req-badge">Obligatorio</span></>}
          {a.is_localizable && <span className="pf-loc-badge">{locale}</span>}
          {a.regulation && <span className="attr-tag attr-tag-reg" style={{ fontSize: 9, padding: '0 5px' }}>⚖ {a.regulation}</span>}
          <span style={{ flex: 1 }} />
          <div className={cn('pf-dot', isFilled(a) ? 'full' : 'empty')} />
        </div>
        {control}
        {a.description && <div className="mf-hint" style={{ marginTop: 4 }}>{a.description}</div>}
      </div>
    );
  }

  const localeWarning = locale !== primary && attributes.some((a) => a.is_localizable) &&
    !attributes.some((a) => a.is_localizable && values[valueKey(a.id, locale)] !== undefined) ? (
      <div style={{ fontSize: 11, color: 'var(--warning)', padding: '8px 10px', background: 'rgba(245,158,11,.08)', borderRadius: 6, marginBottom: 14 }}>
        ⚠ Sin contenido en {locale}. Los cambios en los campos traducibles guardarán la traducción.
      </div>
    ) : null;

  const open = Boolean(productId);

  return (
    <div className={cn('pdp-editor-modal', open && 'open')} onMouseDown={(e) => e.target === e.currentTarget && close()} aria-hidden={!open}>
      <div className="pdp-editor-window" role="dialog" aria-modal="true" aria-label="Editor de producto">
        <div className="pdp-editor-head">
          <div className="pdp-editor-head-row">
            <span className="pdp-editor-sku">{product?.sku}</span>
            <span className="pdp-editor-name">{product?.name ?? (loading ? 'Cargando…' : '')}</span>
            <div style={{ marginLeft: 'auto' }}><LocaleSwitcher value={locale} onChange={setLocale} size="sm" shown={shownLocales}
              onAdd={(l) => setExtraLocales((x) => (x.includes(l) ? x : [...x, l]))} /></div>
            <button className="pdp-editor-close" onClick={close} aria-label="Cerrar">✕</button>
          </div>
          {product && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <div style={{ flex: 1, height: 4, background: 'var(--border)', borderRadius: 2 }}>
                <div style={{ height: '100%', borderRadius: 2, width: `${product.completeness_score}%`, background: completenessColor(product.completeness_score), transition: 'width .3s' }} />
              </div>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{Math.round(product.completeness_score)}%</span>
            </div>
          )}
        </div>

        <div className="pdp-editor-tabs-bar">
          <button className={cn('pdp-editor-tab', tab === 'ficha' && 'active')} onClick={() => setTab('ficha')}>Ficha completa</button>
          {groupTabs.map((g) => (
            <button key={g.id} className={cn('pdp-editor-tab', tab === `grp:${g.id}` && 'active')} onClick={() => setTab(`grp:${g.id}`)}>{g.name}</button>
          ))}
          <button className={cn('pdp-editor-tab', tab === 'dam' && 'active')} onClick={() => setTab('dam')}>Activos DAM</button>
          <button className={cn('pdp-editor-tab', tab === 'compliance' && 'active')} onClick={() => setTab('compliance')}>
            ⚖️ Compliance
            {score < 80 && (
              <span style={{ background: scoreColor(score), color: '#fff', fontSize: 9, padding: '1px 5px', borderRadius: 999, marginLeft: 4 }}>
                {errors.length || '!'}
              </span>
            )}
          </button>
          <button className={cn('pdp-editor-tab', tab === 'timeline' && 'active')} onClick={() => setTab('timeline')}>Timeline</button>
        </div>

        <div className="pdp-editor-content">
          {error ? (
            <div className="pdp-empty" style={{ color: 'var(--danger)' }}>{error}</div>
          ) : !product ? (
            <div className="pdp-empty">Cargando ficha…</div>
          ) : tab === 'ficha' ? (
            <>
              {localeWarning}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', marginBottom: 16, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Estado:</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  {PRODUCT_STATUSES.map((s) => {
                    const active = product.status === s.value;
                    const blocked = s.value === 'published' && !active && compliance?.is_publishable === false;
                    return (
                      <button key={s.value} className="pdp-status-btn" disabled={!canWrite || dirty || blocked}
                        title={blocked ? 'No cumple compliance: revisa la pestaña Compliance' : dirty ? 'Guarda los cambios antes de cambiar el estado' : undefined}
                        onClick={() => handleStatus(s.value)}
                        style={active ? { borderColor: s.color, background: `color-mix(in srgb, ${s.color} 14%, transparent)`, color: s.color, fontWeight: 600 } : undefined}>
                        {active ? '● ' : ''}{s.label}{blocked ? ' 🔒' : ''}
                      </button>
                    );
                  })}
                </div>
                <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>
                  Completitud: <strong style={{ color: completenessColor(product.completeness_score) }}>{Math.round(product.completeness_score)}%</strong>
                  &nbsp;·&nbsp; Score: <strong style={{ color: '#f59e0b' }}>{product.quality_score}/100</strong>
                  &nbsp;·&nbsp; Compliance: <strong style={{ color: scoreColor(score) }}>{score}</strong>
                </span>
              </div>

              <div className="ficha-group-section">
                <div className="ficha-group-title">Datos del producto</div>
                <div className="modal-grid-2">
                  <div className="pf-row">
                    <div className="pf-label-row"><label className="pf-label" htmlFor="pe-sku">SKU</label></div>
                    <input className="mf-input" id="pe-sku" value={base.sku} readOnly={!canWrite} onChange={(e) => setBase((b) => ({ ...b, sku: e.target.value }))} />
                  </div>
                  <div className="pf-row">
                    <div className="pf-label-row"><label className="pf-label" htmlFor="pe-name">Nombre</label></div>
                    <input className="mf-input" id="pe-name" value={base.name} readOnly={!canWrite} onChange={(e) => setBase((b) => ({ ...b, name: e.target.value }))} />
                  </div>
                </div>
                <div className="pf-row">
                  <div className="pf-label-row"><label className="pf-label" htmlFor="pe-cat">Categoría</label></div>
                  <select className="mf-select" id="pe-cat" disabled={!canWrite} value={base.category_id ?? ''}
                    onChange={(e) => setBase((b) => ({ ...b, category_id: e.target.value || null }))}>
                    <option value="">— Sin categoría —</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.tree_name ? `${c.tree_name} › ` : ''}{'  '.repeat(c.level - 1)}{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {groupTabs.length === 0 ? (
                <div className="pdp-empty">No hay atributos activos. Créalos en el módulo de Atributos.</div>
              ) : groupTabs.map((g) => (
                <div className="ficha-group-section" key={g.id}>
                  <div className="ficha-group-title">{g.name}</div>
                  {g.attrs.map((a) => renderField(a))}
                </div>
              ))}
            </>
          ) : tab.startsWith('grp:') ? (
            <>
              {localeWarning}
              {(groupTabs.find((g) => `grp:${g.id}` === tab)?.attrs ?? []).map((a) => renderField(a))}
            </>
          ) : tab === 'dam' ? (
            <>
              {ASSET_TYPES.map(({ type, label, icon }) => {
                const list = assets.filter((x) => x.file_type === type);
                return (
                  <div key={type} style={{ marginBottom: 20 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.6px', color: 'var(--text-muted)', marginBottom: 10 }}>
                      {icon} {label} <span style={{ fontSize: 11, background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 999, padding: '1px 8px', fontWeight: 400 }}>{list.length}</span>
                    </div>
                    {list.length ? (
                      <div className="pdp-assets-grid">
                        {list.map((x) => (
                          <div key={x.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                            <div className="pdp-asset-thumb">{icon}</div>
                            <span style={{ fontSize: 10, color: 'var(--text-muted)', maxWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.file_name}</span>
                          </div>
                        ))}
                      </div>
                    ) : <div className="mf-hint">Sin {label.toLowerCase()} vinculados.</div>}
                  </div>
                );
              })}
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Los activos se suben y vinculan desde el <Link href="/dam" style={{ color: 'var(--accent)' }}>módulo DAM</Link>.
              </div>
            </>
          ) : tab === 'compliance' ? (
            <>
              <div className={cn('compliance-banner', score >= 80 ? 'pass' : score >= 50 ? 'warn' : 'fail')}>
                <div className="compliance-score-big" style={{ color: scoreColor(score) }}>{score}</div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: scoreColor(score), marginBottom: 3 }}>
                    {compliance?.is_publishable ? (score >= 80 ? '✓ Ficha regulatoriamente válida' : '⚠ Publicable, pero requiere atención') : '✕ No publicable — hay requisitos obligatorios sin cumplir'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {errors.length} error{errors.length !== 1 ? 'es' : ''} bloqueante{errors.length !== 1 ? 's' : ''} · {warnings.length} aviso{warnings.length !== 1 ? 's' : ''} · Score {score}/100
                  </div>
                </div>
                {canWrite && compliance?.is_publishable && product.status !== 'published' && !dirty && (
                  <button className="btn-primary" style={{ fontSize: 12 }} onClick={() => handleStatus('published')}>✓ Publicar ahora</button>
                )}
              </div>
              {errors.length > 0 && (
                <div className="compliance-block-publish" style={{ marginBottom: 14, marginTop: 0 }}>
                  🔒 Este producto tiene {errors.length} requisito{errors.length !== 1 ? 's' : ''} bloqueante{errors.length !== 1 ? 's' : ''}. No se podrá publicar hasta resolverlo{errors.length !== 1 ? 's' : ''}.
                </div>
              )}
              {regulations.map((reg) => {
                const regIssues = compliance?.issues.filter((i) => i.regulation === reg.code) ?? [];
                const hasErr = regIssues.some((i) => i.severity === 'error');
                const hasWarn = regIssues.some((i) => i.severity === 'warning');
                const col = hasErr ? '#ef4444' : hasWarn ? '#f59e0b' : '#10b981';
                return (
                  <div className="compliance-reg-card" key={reg.code}>
                    <div className="compliance-reg-header">
                      <span className="compliance-reg-icon">{reg.icon}</span>
                      <span className="compliance-reg-name">{reg.name}</span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', marginRight: 8 }}>{reg.description}</span>
                      <span className="compliance-reg-deadline">{reg.deadline_label}</span>
                      <div className="compliance-status-dot" style={{ background: col, marginLeft: 8 }} />
                      <span style={{ fontSize: 11, color: col, fontWeight: 600, marginLeft: 4 }}>{hasErr ? 'Incompleto' : hasWarn ? 'Parcial' : 'Cumple'}</span>
                    </div>
                    <div className="compliance-reg-body">
                      {regIssues.length ? regIssues.map((iss, i) => {
                        const g = groupOfField(iss.field);
                        return (
                          <div className={cn('compliance-issue', iss.severity)} key={i}>
                            <span>{iss.severity === 'error' ? '🔴' : '⚠️'}</span>
                            <div>
                              <div style={{ fontWeight: 500 }}>{iss.message}</div>
                              {g && (
                                <div style={{ fontSize: 11, opacity: 0.8, marginTop: 2 }}>
                                  → <a href="#" style={{ color: 'inherit', textDecoration: 'underline' }}
                                    onClick={(e) => { e.preventDefault(); setTab(`grp:${g}`); }}>Completar el campo</a>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      }) : <div className="compliance-issue ok">✅ Todos los requisitos de esta regulación están cubiertos.</div>}
                    </div>
                  </div>
                );
              })}
              <div style={{ marginTop: 14, padding: '12px 14px', background: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', fontSize: 11, color: 'var(--text-muted)' }}>
                ℹ️ El compliance se recalcula automáticamente cada vez que guardas la ficha. El análisis de Green Claims busca en el nombre y los textos del producto términos medioambientales no verificados.
                Los campos regulatorios se gestionan en el módulo de Atributos (grupo &quot;Regulatorio&quot;).
              </div>
            </>
          ) : (
            history.length ? history.map((h) => (
              <div className="pdp-timeline-item" key={h.id}>
                <div className="pdp-timeline-dot" />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13 }}>
                    <strong>{h.user_name ?? 'Sistema'}</strong> → <em>{h.field}</em>
                    {h.locale && <span style={{ fontSize: 10, marginLeft: 6 }} className="pf-loc-badge">{h.locale}</span>}
                  </div>
                  {h.field !== 'creado' && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                      {h.old_value && <span className="pdp-diff-old">{STATUS_LABEL[h.old_value] ?? displayValue(h.old_value)}</span>}
                      {h.new_value && <span className="pdp-diff-new">{STATUS_LABEL[h.new_value] ?? displayValue(h.new_value)}</span>}
                      {!h.new_value && <span className="pdp-diff-new">(vacío)</span>}
                    </div>
                  )}
                  <div className="pdp-timeline-meta">{timeAgo(h.created_at)}</div>
                </div>
              </div>
            )) : <div className="pdp-empty">Sin cambios registrados.</div>
          )}
        </div>

        {canWrite && (
          <div className="pdp-editor-footer">
            {dirty && <span style={{ fontSize: 12, color: 'var(--warning)' }}>● Cambios sin guardar</span>}
            <span style={{ flex: 1 }} />
            <button className="btn-secondary" onClick={close}>Cerrar</button>
            <button className="btn-primary" onClick={handleSave} disabled={!dirty || saving}>{saving ? 'Guardando…' : 'Guardar cambios'}</button>
          </div>
        )}
      </div>
    </div>
  );
}
