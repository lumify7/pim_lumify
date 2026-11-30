'use client';

import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import type { ProfileInput } from '@/hooks/useImportExport';
import { localeName } from '@/lib/locales';
import { descendantIds } from '@/lib/categories';
import {
  ENTITIES, MODES, USAGES, profileColumns,
  type IoEntity, type IoProfile, type ProfileConfig, type ProfileContext,
} from '@/lib/importExport';
import { cn } from '@/lib/utils';

const NO_GROUP = '__none';
const EMPTY: ProfileInput = { name: '', description: '', entity: 'products', usage: 'both', mode: 'upsert', config: {} };

export function ProfileFormModal({
  open, profile, duplicate, ctx, onClose, onSave,
}: {
  open: boolean;
  profile: IoProfile | null;   // null = nuevo
  duplicate?: boolean;         // crear copia de `profile`
  ctx: ProfileContext;
  onClose: () => void;
  onSave: (input: ProfileInput, id?: string) => Promise<string | null>;
}) {
  const [form, setForm] = useState<ProfileInput>(EMPTY);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(profile && !duplicate);
  const extraLocales = ctx.locales.filter((l) => l !== ctx.primary);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSearch('');
    if (profile) {
      const { id: _id, updated_at: _u, ...rest } = profile;
      setForm({ ...rest, description: rest.description ?? '', name: duplicate ? `${rest.name} (copia)` : rest.name });
    } else setForm(EMPTY);
  }, [open, profile, duplicate]);

  const set = <K extends keyof ProfileInput>(k: K, v: ProfileInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setConfig = (patch: Partial<ProfileConfig>) => setForm((f) => ({ ...f, config: { ...f.config, ...patch } }));
  const spec = ENTITIES[form.entity];
  const optional = spec.fields.filter((f) => !f.locked);
  const fields = new Set(form.config.fields ?? optional.map((f) => f.key));
  const locales = new Set(form.config.locales ?? []);
  const hasLocalized = form.entity === 'products' || form.entity === 'attributes' || form.entity === 'attribute_options';

  // ─── Atributos (productos) ────────────────────────────────────────
  const assetGroups = useMemo(() => new Set(ctx.groups.filter((g) => g.scope === 'asset').map((g) => g.id)), [ctx.groups]);
  // En perfiles de productos no entran los metadatos de activos DAM
  const activeAttrs = useMemo(() => ctx.attributes.filter((a) => a.status !== 'archived' && !(a.group_id && assetGroups.has(a.group_id))), [ctx.attributes, assetGroups]);
  const attrGroups = useMemo(() => {
    const list = ctx.groups.filter((g) => g.scope !== 'asset').map((g) => ({ id: g.id, name: g.name, attrs: activeAttrs.filter((a) => a.group_id === g.id) }));
    list.push({ id: NO_GROUP, name: 'Sin grupo', attrs: activeAttrs.filter((a) => !a.group_id) });
    return list.filter((g) => g.attrs.length);
  }, [ctx.groups, activeAttrs]);
  const selectedCodes = new Set(form.config.attribute_codes ?? []);
  const term = search.trim().toLowerCase();

  function setCodes(codes: Set<string>) {
    // Se guardan en el orden de grupos y atributos de la plataforma
    setConfig({ attribute_codes: attrGroups.flatMap((g) => g.attrs).filter((a) => codes.has(a.code)).map((a) => a.code) });
  }
  function toggleCode(code: string) {
    const next = new Set(selectedCodes);
    if (next.has(code)) next.delete(code); else next.add(code);
    setCodes(next);
  }
  function toggleGroupAttrs(codes: string[], on: boolean) {
    const next = new Set(selectedCodes);
    codes.forEach((c) => (on ? next.add(c) : next.delete(c)));
    setCodes(next);
  }

  // ─── Alcance ──────────────────────────────────────────────────────
  const roots = ctx.categories.filter((c) => c.tree_id === form.config.tree_id && !c.parent_id);
  const metaAttrs = ctx.attributes.filter((a) => a.status !== 'archived' && a.group_id && assetGroups.has(a.group_id));
  const optionAttrs = ctx.attributes.filter((a) => a.status !== 'archived').filter((a) => a.type === 'select' || a.type === 'multiselect');

  function toggleIn(key: 'fields' | 'locales' | 'group_ids' | 'attribute_codes', value: string, current: Set<string>) {
    const next = new Set(current);
    if (next.has(value)) next.delete(value); else next.add(value);
    setConfig({ [key]: Array.from(next) });
  }

  const columns = profileColumns({ entity: form.entity, config: form.config }, ctx);

  async function submit() {
    const name = form.name.trim();
    if (!name) return setError('Ponle un nombre al perfil.');
    if (form.entity === 'products' && !(form.config.attribute_codes ?? []).length && !window.confirm('El perfil no incluye ningún atributo (solo SKU, nombre, categoría y estado). ¿Guardarlo así?')) return;
    setSaving(true);
    const config: ProfileConfig = { ...form.config };
    if (form.entity !== 'products') { delete config.category_id; if (form.entity !== 'attribute_options' && form.entity !== 'assets') delete config.attribute_codes; }
    if (form.entity !== 'products' && form.entity !== 'categories') delete config.tree_id;
    if (form.entity !== 'attributes') delete config.group_ids;
    if (form.entity === 'categories' || form.entity === 'assets') delete config.locales;
    const err = await onSave({ ...form, mode: form.entity === 'assets' ? 'update' : form.mode, name, description: form.description?.trim() || null, config }, isEdit ? profile!.id : undefined);
    setSaving(false);
    if (err) setError(err);
  }

  return (
    <Modal open={open} onClose={onClose} width={760}
      title={isEdit ? 'Editar perfil' : duplicate ? 'Duplicar perfil' : 'Nuevo perfil de import/export'}
      subtitle="Define qué columnas lleva el archivo y qué se puede importar"
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          <button className="btn-secondary" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn-primary" onClick={submit} disabled={saving}>{saving ? 'Guardando…' : 'Guardar perfil'}</button>
        </>
      }>
      <div className="modal-section-title">Datos del perfil</div>
      <div className="modal-grid-2">
        <div className="mf-group">
          <label className="mf-label" htmlFor="pf-name">Nombre *</label>
          <input className="mf-input" id="pf-name" autoFocus placeholder="Ej: Textil · ficha de marketplace" value={form.name} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="pf-desc">Descripción</label>
          <input className="mf-input" id="pf-desc" placeholder="Para qué se usa" value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} />
        </div>
      </div>

      <div className="mf-group" style={{ marginTop: 14 }}>
        <label className="mf-label">Qué datos *</label>
        <div className="ie-cat-grid">
          {(Object.keys(ENTITIES) as IoEntity[]).map((e) => (
            <div key={e} role="button" tabIndex={isEdit ? -1 : 0}
              className={cn('ie-cat-card', form.entity === e && 'selected')}
              style={isEdit && form.entity !== e ? { opacity: 0.4, cursor: 'default' } : undefined}
              onClick={() => !isEdit && setForm((f) => ({ ...f, entity: e, config: {}, mode: e === 'assets' ? 'update' : f.mode }))}
              onKeyDown={(ev) => ev.key === 'Enter' && !isEdit && setForm((f) => ({ ...f, entity: e, config: {}, mode: e === 'assets' ? 'update' : f.mode }))}>
              <div className="ie-cat-card-name">{ENTITIES[e].icon} {ENTITIES[e].label}</div>
              <div className="ie-cat-card-meta">{ENTITIES[e].description}</div>
            </div>
          ))}
        </div>
        {isEdit && <span className="mf-hint">El tipo de datos no se puede cambiar. Duplica el perfil si necesitas otro.</span>}
      </div>

      <div className="modal-grid-2" style={{ marginTop: 14 }}>
        <div className="mf-group">
          <label className="mf-label" htmlFor="pf-usage">Uso</label>
          <select className="mf-select" id="pf-usage" value={form.usage} onChange={(e) => set('usage', e.target.value as ProfileInput['usage'])}>
            {USAGES.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
          </select>
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="pf-mode">Al importar</label>
          <select className="mf-select" id="pf-mode" value={form.entity === 'assets' ? 'update' : form.mode} disabled={form.usage === 'export' || form.entity === 'assets'} onChange={(e) => set('mode', e.target.value as ProfileInput['mode'])}>
            {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </div>
      </div>

      {/* ── Alcance ── */}
      {(form.entity === 'products' || form.entity === 'categories') && (
        <>
          <div className="modal-section-title">Alcance · árbol de categorías</div>
          <div className="ie-tree-grid">
            <button type="button" className={cn('ie-tree-pill', !form.config.tree_id && 'selected')}
              onClick={() => setConfig({ tree_id: null, category_id: null })}>
              {form.entity === 'products' ? 'Todo el catálogo' : 'Todos los árboles'}
            </button>
            {ctx.trees.map((t) => (
              <button key={t.id} type="button" className={cn('ie-tree-pill', form.config.tree_id === t.id && 'selected')}
                onClick={() => setConfig({ tree_id: t.id, category_id: null })}>{t.name}</button>
            ))}
          </div>
          {form.entity === 'products' && form.config.tree_id && (
            <>
              <div className="ie-section-title" style={{ marginTop: 14 }}>Categoría N1 <span>· opcional, incluye sus subcategorías</span></div>
              <div className="ie-cat-grid">
                <div role="button" tabIndex={0} className={cn('ie-cat-card', !form.config.category_id && 'selected')}
                  onClick={() => setConfig({ category_id: null })} onKeyDown={(e) => e.key === 'Enter' && setConfig({ category_id: null })}>
                  <div className="ie-cat-card-name">Todo el árbol</div>
                </div>
                {roots.map((c) => (
                  <div key={c.id} role="button" tabIndex={0} className={cn('ie-cat-card', form.config.category_id === c.id && 'selected')}
                    onClick={() => setConfig({ category_id: c.id })} onKeyDown={(e) => e.key === 'Enter' && setConfig({ category_id: c.id })}>
                    <div className="ie-cat-card-name">{c.name}</div>
                    <div className="ie-cat-card-meta"><code style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 10 }}>{c.code}</code> · {descendantIds(ctx.categories, c.id).size} subcats</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {form.entity === 'attributes' && ctx.groups.length > 0 && (
        <>
          <div className="modal-section-title">Alcance · grupos <span className="mf-hint" style={{ textTransform: 'none', letterSpacing: 0 }}>(ninguno marcado = todos)</span></div>
          <div className="ie-group-grid">
            {ctx.groups.map((g) => (
              <label key={g.id} className="ie-group-chip">
                <input type="checkbox" checked={(form.config.group_ids ?? []).includes(g.id)}
                  onChange={() => toggleIn('group_ids', g.id, new Set(form.config.group_ids ?? []))} /> {g.name}
              </label>
            ))}
          </div>
        </>
      )}

      {form.entity === 'attribute_options' && (
        <>
          <div className="modal-section-title">Alcance · atributos <span className="mf-hint" style={{ textTransform: 'none', letterSpacing: 0 }}>(ninguno marcado = todos los de opciones)</span></div>
          {optionAttrs.length ? (
            <div className="mf-channel-list">
              {optionAttrs.map((a) => (
                <span key={a.id} className={selectedCodes.has(a.code) ? 'mf-channel-chip selected' : 'mf-channel-chip'}
                  onClick={() => toggleIn('attribute_codes', a.code, selectedCodes)}>
                  {a.name} <code style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 10, opacity: 0.7 }}>{a.code}</code> · {a.options.length}
                </span>
              ))}
            </div>
          ) : <div className="mf-hint">Aún no hay atributos de tipo select o multiselect.</div>}
        </>
      )}

      {form.entity === 'assets' && (
        <>
          <div className="modal-section-title">Metadatos DAM · {selectedCodes.size} de {metaAttrs.length}</div>
          {metaAttrs.length ? (
            <div className="mf-channel-list">
              {metaAttrs.map((a) => (
                <span key={a.id} className={selectedCodes.has(a.code) ? 'mf-channel-chip selected' : 'mf-channel-chip'}
                  onClick={() => toggleIn('attribute_codes', a.code, selectedCodes)} title={`${a.code} · ${a.type}`}>{a.name}</span>
              ))}
            </div>
          ) : <div className="mf-hint">No hay atributos en grupos de metadatos DAM. Créalos en Atributos.</div>}
          <div className="mf-hint" style={{ marginTop: 6 }}>Los activos se crean subiendo archivos en el DAM; con este perfil se actualizan sus datos.</div>
        </>
      )}

      {/* ── Columnas ── */}
      {optional.length > 0 && (
        <>
          <div className="modal-section-title">Columnas</div>
          <div className="ie-group-grid">
            {spec.fields.filter((f) => f.locked).map((f) => (
              <label key={f.key} className="ie-group-chip locked"><input type="checkbox" checked disabled /> {f.label}</label>
            ))}
            {optional.map((f) => (
              <label key={f.key} className="ie-group-chip">
                <input type="checkbox" checked={fields.has(f.key)} onChange={() => toggleIn('fields', f.key, fields)} /> {f.label}{f.requiredNew ? ' ★' : ''}
              </label>
            ))}
          </div>
          {spec.fields.some((f) => f.requiredNew) && <div className="mf-hint" style={{ marginTop: 6 }}>★ Necesaria para crear registros nuevos.</div>}
        </>
      )}

      {form.entity === 'products' && (
        <>
          <div className="modal-section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Atributos · {selectedCodes.size} de {activeAttrs.length}</span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, textTransform: 'none', letterSpacing: 0 }}>
              <button type="button" className="mini-btn" onClick={() => setCodes(new Set(activeAttrs.map((a) => a.code)))}>Todos</button>
              <button type="button" className="mini-btn" onClick={() => setCodes(new Set(activeAttrs.filter((a) => a.is_required).map((a) => a.code)))}>Solo obligatorios</button>
              <button type="button" className="mini-btn" onClick={() => setCodes(new Set())}>Ninguno</button>
            </span>
          </div>
          <input className="mf-input" placeholder="Buscar atributo por nombre o código…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ marginBottom: 10 }} />
          {attrGroups.length === 0 && <div className="mf-hint">Aún no hay atributos.</div>}
          {attrGroups.map((g) => {
            const shown = g.attrs.filter((a) => !term || a.name.toLowerCase().includes(term) || a.code.includes(term));
            if (!shown.length) return null;
            const allOn = g.attrs.every((a) => selectedCodes.has(a.code));
            return (
              <div key={g.id} style={{ marginBottom: 12 }}>
                <label className="mf-checkbox" style={{ width: 'fit-content', fontWeight: 500, marginBottom: 6 }}>
                  <input type="checkbox" checked={allOn} onChange={() => toggleGroupAttrs(g.attrs.map((a) => a.code), !allOn)} />
                  {g.name} <span className="mf-hint">({g.attrs.filter((a) => selectedCodes.has(a.code)).length}/{g.attrs.length})</span>
                </label>
                <div className="mf-channel-list">
                  {shown.map((a) => (
                    <span key={a.id} className={selectedCodes.has(a.code) ? 'mf-channel-chip selected' : 'mf-channel-chip'}
                      onClick={() => toggleCode(a.code)} title={`${a.code} · ${a.type}${a.is_localizable ? ' · traducible' : ''}`}>
                      {a.is_required ? '★ ' : ''}{a.name}{a.status === 'draft' ? ' (draft)' : ''}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </>
      )}

      {hasLocalized && extraLocales.length > 0 && (
        <>
          <div className="modal-section-title">Traducciones</div>
          <div className="ie-group-grid">
            <label className="ie-group-chip locked"><input type="checkbox" checked disabled /> {ctx.primary} · {localeName(ctx.primary)}</label>
            {extraLocales.map((l) => (
              <label key={l} className="ie-group-chip">
                <input type="checkbox" checked={locales.has(l)} onChange={() => toggleIn('locales', l, locales)} /> {l} · {localeName(l)}
              </label>
            ))}
          </div>
          <div className="mf-hint" style={{ marginTop: 6 }}>
            {form.entity === 'products' ? 'Añade columnas código@IDIOMA para los atributos traducibles.' : 'Añade columnas para traducir los nombres y etiquetas.'}
          </div>
        </>
      )}

      <div className="modal-section-title">Columnas del archivo · {columns.length}</div>
      <div className="ie-cols-preview">
        {columns.map((c) => (
          <span key={c.header} className={cn('ie-col-chip', c.field?.locked || c.requiredNew ? 'ie-col-required' : 'ie-col-optional')}>
            {c.field?.locked ? '🔑 ' : c.requiredNew ? '★ ' : ''}{c.header}
          </span>
        ))}
      </div>
    </Modal>
  );
}
