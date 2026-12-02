'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useProductEditor, valueKey, type ProductKind } from '@/hooks/useProductEditor';
import { useToast } from '@/hooks/useToast';
import { LocaleSwitcher } from '@/components/products/LocaleSwitcher';
import { ProductAssetsTab } from '@/components/products/ProductAssetsTab';
import { ProductChannelsTab } from '@/components/products/ProductChannelsTab';
import { ProductWorkflowsTab } from '@/components/products/ProductWorkflowsTab';
import { ProductVariantsTab } from '@/components/products/ProductVariantsTab';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { usePermissions } from '@/hooks/usePermissions';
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


const STATUS_LABEL: Record<string, string> = { published: 'Publicado', draft: 'Borrador', incomplete: 'Incompleto' };

type Tab = string; // 'ficha' | 'grp:<id>' | 'dam' | 'compliance' | 'timeline'

export function ProductEditor({
  productId, categories, canWrite, onClose, onChanged, onOpenProduct,
}: {
  /** Abre otra ficha (padre o variante) en este mismo editor. */
  onOpenProduct?: (id: string) => void;
  productId: string | null;
  categories: CategoryOption[];
  canWrite: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const perms = usePermissions();
  const {
    product, attributes: allAttributes, groups, values, compliance, regulations: allRegulations, history, assets, familyCtx,
    variantCtx, createVariants, unlinkVariant, forcePublish, removeOverride,
    loading, error, save, setStatus,
    setMainAsset, unlinkAsset, linkAssets, searchAssets, uploadToProduct,
  } =
    useProductEditor(productId);

  const [tab, setTab] = useState<Tab>('ficha');
  const primary = orgLocales(useCurrentUser().organization.locales)[0];
  const [locale, setLocale] = useState(primary);
  // Idiomas configurados que el usuario ha añadido a esta ficha (aún sin contenido)
  const [extraLocales, setExtraLocales] = useState<string[]>([]);
  const [base, setBase] = useState<{ sku: string; name: string; category_id: string | null; family_id: string | null; kind: ProductKind; parent_id: string | null }>(
    { sku: '', name: '', category_id: null, family_id: null, kind: 'simple', parent_id: null });
  const [changes, setChanges] = useState<Record<string, Json | null>>({});
  // Texto tal cual lo escribe el usuario (sin recortar) para que los espacios no se pierdan
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  // Publicación forzada (sin cumplir compliance)
  const [forceOpen, setForceOpen] = useState(false);
  const [forceReason, setForceReason] = useState('');
  const [forceNow, setForceNow] = useState(true);
  const [forceError, setForceError] = useState<string | null>(null);
  const [unforceOpen, setUnforceOpen] = useState(false);

  useEffect(() => {
    if (product) setBase({ sku: product.sku, name: product.name, category_id: product.category_id, family_id: product.family_id, kind: product.kind, parent_id: product.parent_id });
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

  const baseDirty = Boolean(product && (base.sku !== product.sku || base.name !== product.name || base.category_id !== product.category_id || base.family_id !== product.family_id
    || base.kind !== product.kind || base.parent_id !== product.parent_id));

  // ── Familia: la de la ficha o la de la categoría (o su superior más cercana) ──
  const categoryFamilyId = useMemo(() => {
    let id = base.category_id;
    for (let i = 0; id && i < 50; i++) {
      const c = familyCtx.categories.find((x) => x.id === id);
      if (!c) break;
      if (c.family_id) return c.family_id;
      id = c.parent_id;
    }
    return null;
  }, [base.category_id, familyCtx.categories]);
  const family = familyCtx.families.find((f) => f.id === (base.family_id ?? categoryFamilyId)) ?? null;
  const categoryFamilyName = familyCtx.families.find((f) => f.id === categoryFamilyId)?.name ?? null;

  // Regulaciones que aplican: las generales y las sectoriales de la familia
  const regulations = useMemo(
    () => allRegulations.filter((r) => r.applies_by_default || Boolean(family?.regulation_codes.includes(r.code))),
    [allRegulations, family],
  );

  // Con familia: solo sus atributos, los que piden sus regulaciones y los que ya tienen valor
  const { attributes, outOfFamily } = useMemo(() => {
    if (!family) return { attributes: allAttributes, outOfFamily: new Set<string>() };
    const links = new Map(familyCtx.links.filter((l) => l.family_id === family.id).map((l) => [l.attribute_id, l]));
    const regRequired = new Set(regulations.flatMap((r) => r.required_attributes));
    const regAll = new Set(regulations.flatMap((r) => [...r.required_attributes, ...r.recommended_attributes]));
    const withValue = new Set(Object.keys(values).map((k) => k.split('|')[0]));
    const out = new Set<string>();
    const list = allAttributes
      .filter((a) => {
        if (links.has(a.id) || regAll.has(a.code)) return true;
        if (withValue.has(a.id)) { out.add(a.id); return true; }
        return false;
      })
      .map((a) => ({ ...a, is_required: Boolean(links.get(a.id)?.required) || regRequired.has(a.code) }))
      .sort((x, y) => (links.get(x.id)?.sort_order ?? 9999) - (links.get(y.id)?.sort_order ?? 9999));
    return { attributes: list, outOfFamily: out };
  }, [family, familyCtx.links, allAttributes, regulations, values]);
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
  const hasValue = (v: Json | undefined) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);
  // Valor del padre que hereda una variante (solo atributos que no son de nivel «sku»)
  const inherited = (a: Attribute): Json | undefined =>
    product?.parent_id && a.level !== 'sku' ? variantCtx.parentValues[keyFor(a)] : undefined;
  const isFilled = (a: Attribute) => hasValue(current(a)) || hasValue(inherited(a));
  const inheritedText = (a: Attribute) => {
    const v = inherited(a);
    if (!hasValue(v)) return null;
    if (a.type === 'select') {
      const o = a.options.find((x) => x.value === String(v));
      return o ? optionLabel(o, locale) : String(v);
    }
    if (a.type === 'multiselect' && Array.isArray(v)) {
      return v.map((x) => { const o = a.options.find((y) => y.value === String(x)); return o ? optionLabel(o, locale) : String(x); }).join(', ');
    }
    const t = displayValue(v);
    return t.length > 140 ? `${t.slice(0, 140)}…` : t;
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

  function openOther(id: string) {
    if (!onOpenProduct) return;
    if (dirty && !window.confirm('Hay cambios sin guardar. ¿Abrir el otro producto sin guardar?')) return;
    onOpenProduct(id);
  }

  async function handleSave() {
    if (!product) return;
    if (!base.sku.trim() || !base.name.trim()) return toast('Campos requeridos', 'El SKU y el nombre no pueden estar vacíos.', 'error');
    setSaving(true);
    const patch: Record<string, unknown> = {};
    if (base.sku !== product.sku) patch.sku = base.sku.trim();
    if (base.name !== product.name) patch.name = base.name.trim();
    if (base.category_id !== product.category_id) patch.category_id = base.category_id;
    if (base.family_id !== product.family_id) patch.family_id = base.family_id;
    if (base.kind !== product.kind || base.parent_id !== product.parent_id) {
      if (base.kind === 'variant' && !base.parent_id) { setSaving(false); return toast('Falta el producto padre', 'Elige de qué producto es variante.', 'error'); }
      patch.kind = base.kind;
      patch.parent_id = base.kind === 'variant' ? base.parent_id : null;
    }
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
          {base.kind === 'parent' && a.level === 'sku' && <span className="attr-tag" style={{ fontSize: 9, padding: '0 5px' }} title="Atributo de nivel sku: cada variante tiene su propio valor">Por variante</span>}
          {outOfFamily.has(a.id) && <span className="attr-tag" style={{ fontSize: 9, padding: '0 5px' }} title="Tiene valor, pero no pertenece a la familia del producto">Fuera de la familia</span>}
          <span style={{ flex: 1 }} />
          <div className={cn('pf-dot', isFilled(a) ? 'full' : 'empty')} />
        </div>
        {control}
        {!hasValue(current(a)) && inheritedText(a) && (
          <div className="mf-hint" style={{ marginTop: 4 }}>↳ Heredado de {variantCtx.parent?.sku ?? 'el padre'}: <span style={{ color: 'var(--text-secondary)' }}>{inheritedText(a)}</span>. Escribe un valor para sustituirlo en esta variante.</div>
        )}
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
          {(product?.kind === 'parent' || base.kind === 'parent') && (
            <button className={cn('pdp-editor-tab', tab === 'variantes' && 'active')} onClick={() => setTab('variantes')}>Variantes ({variantCtx.variants.length})</button>
          )}
          <button className={cn('pdp-editor-tab', tab === 'dam' && 'active')} onClick={() => setTab('dam')}>Activos DAM</button>
          <button className={cn('pdp-editor-tab', tab === 'canales' && 'active')} onClick={() => setTab('canales')}>Canales</button>
          <button className={cn('pdp-editor-tab', tab === 'workflows' && 'active')} onClick={() => setTab('workflows')}>Workflows</button>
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
                    const blocked = s.value === 'published' && !active && compliance?.is_publishable === false && !product.compliance_override;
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

              {product.parent_id && variantCtx.parent && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 8, marginBottom: 14,
                  background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.25)', fontSize: 13 }}>
                  <span>↳ Variante de <strong>{variantCtx.parent.sku}</strong> · {variantCtx.parent.name}. Los campos vacíos muestran el valor heredado del padre.</span>
                  {onOpenProduct && <button className="mini-btn" style={{ marginLeft: 'auto' }} onClick={() => openOther(variantCtx.parent!.id)}>Abrir padre</button>}
                </div>
              )}
              {product.kind === 'parent' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 8, marginBottom: 14,
                  background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.25)', fontSize: 13 }}>
                  <span>◆ Producto padre con {variantCtx.variants.length} variante(s). Lo que rellenes aquí lo heredan todas.</span>
                  <button className="mini-btn" style={{ marginLeft: 'auto' }} onClick={() => setTab('variantes')}>Ver variantes</button>
                </div>
              )}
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
                <div className="pf-row">
                  <div className="pf-label-row"><span className="pf-label">Tipo de producto</span></div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {([['simple', 'Producto simple'], ['parent', 'Padre (con variantes)'], ['variant', 'Variante de otro producto']] as const).map(([k, l]) => {
                      const locked = product.kind === 'parent' && variantCtx.variants.length > 0 && k !== 'parent';
                      return (
                        <button key={k} type="button" className={cn('pdp-lang-option', base.kind === k && 'active')} disabled={!canWrite || locked}
                          title={locked ? 'Tiene variantes: sepáralas o elimínalas antes de cambiar el tipo' : undefined}
                          onClick={() => setBase((b) => ({ ...b, kind: k, parent_id: k === 'variant' ? b.parent_id : null }))}>{l}</button>
                      );
                    })}
                  </div>
                  {base.kind === 'variant' && (
                    <select className="mf-select" style={{ marginTop: 8 }} aria-label="Producto padre" disabled={!canWrite} value={base.parent_id ?? ''}
                      onChange={(e) => setBase((b) => ({ ...b, parent_id: e.target.value || null }))}>
                      <option value="">— Elige el producto padre —</option>
                      {variantCtx.candidates.map((c) => <option key={c.id} value={c.id}>{c.sku} · {c.name}{c.kind === 'simple' ? ' (pasará a ser padre)' : ''}</option>)}
                    </select>
                  )}
                  <div className="mf-hint" style={{ marginTop: 4 }}>
                    {base.kind === 'parent' ? 'Guarda y usa la pestaña «Variantes» para crear sus tallas, tamaños, colores…'
                      : base.kind === 'variant' ? 'La variante hereda del padre los datos que no sean de nivel «sku» mientras no tenga valor propio.'
                        : 'Un producto sin variantes.'}
                  </div>
                </div>
                <div className="pf-row">
                  <div className="pf-label-row"><label className="pf-label" htmlFor="pe-family">Familia</label></div>
                  <select className="mf-select" id="pe-family" disabled={!canWrite} value={base.family_id ?? ''}
                    onChange={(e) => setBase((b) => ({ ...b, family_id: e.target.value || null }))}>
                    <option value="">{categoryFamilyName ? `Según su categoría (${categoryFamilyName})` : '— Sin familia —'}</option>
                    {familyCtx.families.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                  <div className="mf-hint" style={{ marginTop: 4 }}>
                    {family ? `Se muestran los atributos de «${family.name}» y se aplican sus regulaciones.` : 'Sin familia: se muestran todos los atributos y solo las regulaciones generales.'}
                    {' '}<a href="/atributos/familias" style={{ color: 'var(--accent)' }}>Gestionar familias</a>
                  </div>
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
            <ProductAssetsTab product={{ id: product.id, sku: product.sku, name: product.name }} assets={assets}
              canLink={canWrite || perms.canWrite('dam')} canUpload={perms.canWrite('dam')}
              setMainAsset={setMainAsset} unlinkAsset={unlinkAsset} linkAssets={linkAssets}
              searchAssets={searchAssets} uploadToProduct={uploadToProduct} />
          ) : tab === 'canales' ? (
            <ProductChannelsTab productId={product.id} publishable={compliance?.is_publishable ?? true}
              canWrite={perms.canWrite('canales')} onChanged={onChanged} />
          ) : tab === 'variantes' ? (
            <ProductVariantsTab parent={{ sku: product.sku, name: product.name }} attributes={allAttributes}
              defaultAxes={family?.variant_axes ?? []} variants={variantCtx.variants} locale={locale} canWrite={canWrite}
              dirty={dirty} onOpen={openOther}
              onCreate={async (rows, axes) => {
                const err = await createVariants(rows, axes);
                if (!err) { toast('Variantes creadas', `${rows.length} variante(s) de ${product.sku} en borrador.`); onChanged(); }
                return err;
              }}
              onUnlink={async (id) => {
                const err = await unlinkVariant(id);
                if (err) toast('No se ha podido separar', err, 'error'); else { toast('Variante separada', 'Ahora es un producto simple.'); onChanged(); }
                return err;
              }} />
          ) : tab === 'workflows' ? (
            <ProductWorkflowsTab product={{ id: product.id, sku: product.sku, name: product.name }} canStart={perms.canWrite('workflows')} />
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
              {product.compliance_override && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 8, marginBottom: 14,
                  background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)', fontSize: 13 }}>
                  <span style={{ flex: 1 }}>
                    ⚡ <strong>Publicación forzada</strong>{product.override_by_name ? ` por ${product.override_by_name}` : ''}
                    {product.override_at ? ` · ${new Date(product.override_at).toLocaleString('es-ES')}` : ''}
                    {product.override_reason && <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>Motivo: {product.override_reason}</div>}
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      {compliance?.is_publishable ? 'Ya cumple compliance: puedes quitar el forzado.' : 'Se publica aunque no cumpla. No se despublicará automáticamente mientras siga forzado.'}
                    </div>
                  </span>
                  {perms.canForceCompliance && <button className="btn-secondary" style={{ fontSize: 12 }} onClick={() => setUnforceOpen(true)}>Quitar forzado</button>}
                </div>
              )}
              {!product.compliance_override && compliance?.is_publishable === false && perms.canForceCompliance && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                  <span className="activity-time" style={{ flex: 1 }}>Como PIM Manager puedes publicarlo igualmente, indicando el motivo. Quedará registrado.</span>
                  <button className="btn-secondary" style={{ fontSize: 12, borderColor: 'rgba(245,158,11,0.5)', color: '#f59e0b' }} disabled={dirty}
                    title={dirty ? 'Guarda antes los cambios' : undefined}
                    onClick={() => { setForceReason(''); setForceNow(true); setForceError(null); setForceOpen(true); }}>⚡ Forzar publicación</button>
                </div>
              )}
              {errors.length > 0 && (
                <div className="compliance-block-publish" style={{ marginBottom: 14, marginTop: 0 }}>
                  🔒 Este producto tiene {errors.length} requisito{errors.length !== 1 ? 's' : ''} bloqueante{errors.length !== 1 ? 's' : ''}.{' '}
                  {product.compliance_override ? 'Está publicado por forzado.' : `No se podrá publicar hasta resolverlo${errors.length !== 1 ? 's' : ''}${perms.canForceCompliance ? ' (o forzando la publicación)' : ''}.`}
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
                    <strong>{h.user_name ?? 'Sistema'}</strong> → <em>{h.field === 'publicacion_forzada' ? '⚡ publicación forzada' : h.field}</em>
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

      <Modal open={forceOpen} onClose={() => !saving && setForceOpen(false)} width={560} title="Forzar publicación"
        subtitle={product ? `${product.sku} · no cumple ${errors.length} requisito(s) de compliance` : ''}
        footer={
          <>
            {forceError && <span className="mf-error" style={{ marginRight: 'auto' }}>{forceError}</span>}
            <button className="btn-secondary" onClick={() => setForceOpen(false)} disabled={saving}>Cancelar</button>
            <button className="btn-primary" disabled={saving} onClick={async () => {
              if (forceReason.trim().length < 10) return setForceError('Explica el motivo (mínimo 10 caracteres).');
              setSaving(true);
              const err = await forcePublish(forceReason.trim(), forceNow);
              setSaving(false);
              if (err) return setForceError(err);
              setForceOpen(false);
              toast('Publicación forzada', forceNow ? `${product?.sku} publicado sin cumplir compliance.` : 'Ya se puede publicar y enviar a los canales.');
              onChanged();
            }}>{saving ? 'Guardando…' : '⚡ Forzar'}</button>
          </>
        }>
        <div style={{ fontSize: 13, marginBottom: 12, lineHeight: 1.5 }}>
          El producto se podrá publicar y enviar a los canales aunque tenga requisitos legales sin cumplir. Tú eres responsable de esta decisión:
          quedará registrado quién lo forzó, cuándo y por qué.
        </div>
        {errors.length > 0 && (
          <ul style={{ fontSize: 12, color: 'var(--text-secondary)', margin: '0 0 12px 18px' }}>
            {errors.slice(0, 6).map((e, i) => <li key={i}>{e.regulation_name}: {e.message}</li>)}
            {errors.length > 6 && <li>…y {errors.length - 6} más</li>}
          </ul>
        )}
        <div className="mf-group"><label className="mf-label" htmlFor="force-reason">Motivo *</label>
          <textarea className="mf-textarea" id="force-reason" autoFocus value={forceReason} onChange={(e) => setForceReason(e.target.value)}
            placeholder="Ej: Lanzamiento aprobado por dirección; el proveedor envía la lista INCI esta semana." /></div>
        <label className="mf-checkbox" style={{ marginTop: 10, width: 'fit-content' }}>
          <input type="checkbox" checked={forceNow} onChange={(e) => setForceNow(e.target.checked)} /> Cambiar el estado a «Publicado» ahora
        </label>
      </Modal>

      <ConfirmDialog open={unforceOpen} title="Quitar la publicación forzada" confirmLabel="Quitar forzado"
        message={compliance?.is_publishable
          ? 'El producto ya cumple compliance: seguirá publicado.'
          : 'Como no cumple compliance, pasará a «Incompleto» y se despublicará de los canales.'}
        onCancel={() => setUnforceOpen(false)}
        onConfirm={async () => {
          const err = await removeOverride();
          setUnforceOpen(false);
          if (err) return toast('No se ha podido quitar', err, 'error');
          toast('Forzado quitado', 'Vuelven a aplicarse los requisitos de compliance.');
          onChanged();
        }} />
    </div>
  );
}
