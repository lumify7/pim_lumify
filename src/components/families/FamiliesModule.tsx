'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { AttributesNav } from '@/components/attributes/AttributesNav';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Modal } from '@/components/ui/Modal';
import { FAMILY_TEMPLATES, useFamilies, type Family } from '@/hooks/useFamilies';
import { useToast } from '@/hooks/useToast';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

type DraftAttr = { attribute_id: string; required: boolean };
type Draft = { name: string; description: string; regulation_codes: string[]; variant_axes: string[]; attrs: DraftAttr[] };

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

export function FamiliesModule({ canWrite }: { canWrite: boolean }) {
  const toast = useToast();
  const f = useFamilies();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Family | null>(null);
  const [saving, setSaving] = useState(false);
  const [addId, setAddId] = useState('');

  useEffect(() => {
    if (!f.families.length) { setActiveId(null); return; }
    if (!activeId || !f.families.some((x) => x.id === activeId)) setActiveId(f.families[0].id);
  }, [f.families, activeId]);

  const active = f.families.find((x) => x.id === activeId) ?? null;
  const original = useMemo<Draft | null>(() => active && ({
    name: active.name, description: active.description ?? '', regulation_codes: active.regulation_codes, variant_axes: active.variant_axes,
    attrs: f.links.filter((l) => l.family_id === active.id).sort((a, b) => a.sort_order - b.sort_order)
      .map((l) => ({ attribute_id: l.attribute_id, required: l.required })),
  }), [active, f.links]);
  useEffect(() => setDraft(original), [original]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(original);
  const attrById = useMemo(() => new Map(f.attributes.map((a) => [a.id, a])), [f.attributes]);
  const attrByCode = useMemo(() => new Map(f.attributes.map((a) => [a.code, a])), [f.attributes]);
  const assetGroups = useMemo(() => new Set(f.groups.filter((g) => g.scope === 'asset').map((g) => g.id)), [f.groups]);
  const groupName = (id: string | null) => f.groups.find((g) => g.id === id)?.name ?? 'Sin grupo';

  const general = f.regulations.filter((r) => r.is_active && r.applies_by_default);
  const sectoral = f.regulations.filter((r) => r.is_active && !r.applies_by_default);
  const productsWithFamily = Object.values(f.usage).reduce((s, n) => s + n, 0);

  // Campos exigidos por las regulaciones elegidas que no están en la familia
  const regFields = useMemo(() => {
    if (!draft) return [];
    const regs = f.regulations.filter((r) => r.is_active && (r.applies_by_default || draft.regulation_codes.includes(r.code)));
    const inFamily = new Set(draft.attrs.map((a) => attrById.get(a.attribute_id)?.code));
    const codes = [...new Set(regs.flatMap((r) => [...r.required_attributes, ...r.recommended_attributes]))];
    return codes.filter((c) => !inFamily.has(c));
  }, [draft, f.regulations, attrById]);

  const available = f.attributes.filter((a) => a.status !== 'archived' && !(a.group_id && assetGroups.has(a.group_id))
    && !draft?.attrs.some((d) => d.attribute_id === a.id));

  const setD = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  function move(i: number, dir: -1 | 1) {
    if (!draft) return;
    const j = i + dir;
    if (j < 0 || j >= draft.attrs.length) return;
    const attrs = [...draft.attrs];
    [attrs[i], attrs[j]] = [attrs[j], attrs[i]];
    setD({ attrs });
  }
  function addAttr(id: string) {
    if (!draft || !id) return;
    if (id.startsWith('group:')) {
      const gid = id.slice(6);
      const more = available.filter((a) => a.group_id === gid).map((a) => ({ attribute_id: a.id, required: false }));
      setD({ attrs: [...draft.attrs, ...more] });
    } else setD({ attrs: [...draft.attrs, { attribute_id: id, required: false }] });
    setAddId('');
  }
  function addRegFields() {
    if (!draft) return;
    const reqCodes = new Set(f.regulations.filter((r) => r.applies_by_default || draft.regulation_codes.includes(r.code)).flatMap((r) => r.required_attributes));
    const more = regFields.map((c) => attrByCode.get(c)).filter((a): a is NonNullable<typeof a> => Boolean(a))
      .map((a) => ({ attribute_id: a.id, required: reqCodes.has(a.code) }));
    setD({ attrs: [...draft.attrs, ...more] });
  }

  async function save() {
    if (!active || !draft) return;
    if (!draft.name.trim()) return toast('Falta el nombre', 'La familia necesita un nombre.', 'error');
    setSaving(true);
    const err = await f.saveFamily(active.id,
      { name: draft.name.trim(), description: draft.description.trim() || null, regulation_codes: draft.regulation_codes,
        variant_axes: draft.variant_axes.filter((id) => draft.attrs.some((a) => a.attribute_id === id)) }, draft.attrs);
    setSaving(false);
    if (err) toast('No se ha podido guardar', err, 'error');
    else toast('Familia guardada', `Se han recalculado completitud y compliance de sus ${formatNumber(f.usage[active.id] ?? 0)} producto(s).`);
  }

  // Agrupa los atributos disponibles para el selector
  const availableByGroup = useMemo(() => {
    const m = new Map<string, typeof available>();
    for (const a of available) {
      const k = a.group_id ?? '';
      m.set(k, [...(m.get(k) ?? []), a]);
    }
    return [...m.entries()];
  }, [available]);

  return (
    <div className={cn('page', !canWrite && 'pim-readonly')}>
      <ModulePageHeader icon="◆" iconBg="rgba(99,102,241,0.12)" title="Familias de producto"
        subtitle="Qué atributos tiene cada tipo de producto, cuáles son obligatorios y qué regulaciones le aplican"
        actions={
          <>
            <span className="pim-readonly-badge">👁 Solo lectura</span>
            <Link className="btn-secondary" href="/ayuda/familias">? Cómo funciona</Link>
            {canWrite && <button className="btn-primary" onClick={() => setCreating(true)}>+ Nueva familia</button>}
          </>
        } />
      <AttributesNav active="familias" />

      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{formatNumber(f.families.length)}</div><div className="stat-chip-lbl">Familias</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(productsWithFamily)}</div><div className="stat-chip-lbl">Productos con familia</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: f.withoutFamily ? 'var(--warning)' : 'var(--text-muted)' }}>{formatNumber(f.withoutFamily)}</div><div className="stat-chip-lbl">Productos sin familia</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{formatNumber(sectoral.length)}</div><div className="stat-chip-lbl">Regulaciones sectoriales</div></div>
      </div>

      {f.error && <div className="mf-error" style={{ marginBottom: 12 }}>{f.error}</div>}

      {f.loading ? <div className="activity-time">Cargando…</div> : !f.families.length ? (
        <div className="panel" style={{ textAlign: 'center', padding: 32 }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}>◆</div>
          <div style={{ fontWeight: 500, marginBottom: 6 }}>Aún no hay familias</div>
          <div className="activity-time" style={{ maxWidth: 600, margin: '0 auto 14px' }}>
            Una familia agrupa productos del mismo tipo (perfumes, camisetas, electrónica…). Define sus atributos, cuáles son obligatorios
            y qué regulaciones sectoriales aplican. Así un perfume no te pedirá la composición textil. Asígnala a una categoría y todos sus productos la heredan.
          </div>
          {canWrite && <button className="btn-primary" onClick={() => setCreating(true)}>+ Crear la primera</button>}
        </div>
      ) : (
        <div className="map-layout">
          <aside className="map-sidebar">
            <div className="map-sidebar-title">Familias</div>
            {f.families.map((x) => (
              <div key={x.id} role="button" tabIndex={0} className={cn('map-profile-item', x.id === activeId && 'active')}
                onClick={() => setActiveId(x.id)} onKeyDown={(e) => e.key === 'Enter' && setActiveId(x.id)}>
                <span>◆</span>
                <span className="map-profile-name">{x.name}<div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{x.code}</div></span>
                <span className="map-profile-count" title="Productos">{formatNumber(f.usage[x.id] ?? 0)}</span>
              </div>
            ))}
            {f.withoutFamily > 0 && (
              <div className="activity-time" style={{ padding: '10px 8px', fontSize: 11 }}>
                {formatNumber(f.withoutFamily)} producto(s) sin familia: se les aplican los atributos obligatorios generales y solo las regulaciones generales.
                Asigna la familia en <Link href="/categorias" style={{ color: 'var(--accent)' }}>Categorías</Link> o en la ficha.
              </div>
            )}
          </aside>

          {active && draft && (
            <section className="map-main">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 16, fontWeight: 600 }}>{active.name}</div>
                  <div className="activity-time">{active.code} · {formatNumber(f.usage[active.id] ?? 0)} producto(s) · {draft.attrs.length} atributo(s), {draft.attrs.filter((a) => a.required).length} obligatorio(s)</div>
                </div>
                {canWrite && dirty && <button className="btn-secondary" onClick={() => setDraft(original)} disabled={saving}>Descartar</button>}
                {canWrite && <button className="btn-primary" onClick={save} disabled={!dirty || saving}>{saving ? 'Guardando…' : 'Guardar'}</button>}
                {canWrite && <button className="mini-btn" title="Eliminar familia" onClick={() => setDeleting(active)}>🗑</button>}
              </div>

              <div className="panel">
                <div className="modal-grid-2">
                  <div className="mf-group"><label className="mf-label" htmlFor="fm-name">Nombre</label>
                    <input className="mf-input" id="fm-name" value={draft.name} disabled={!canWrite} onChange={(e) => setD({ name: e.target.value })} /></div>
                  <div className="mf-group"><label className="mf-label" htmlFor="fm-desc">Descripción</label>
                    <input className="mf-input" id="fm-desc" value={draft.description} disabled={!canWrite} placeholder="Opcional" onChange={(e) => setD({ description: e.target.value })} /></div>
                </div>
              </div>

              <div className="panel">
                <div className="panel-title" style={{ marginBottom: 6 }}>Regulaciones</div>
                <div className="activity-time" style={{ marginBottom: 10 }}>
                  Siempre se aplican: {general.map((r) => `${r.icon ?? ''} ${r.name}`).join(' · ') || '—'}. Marca las sectoriales que afectan a esta familia:
                </div>
                <div className="mf-checkbox-grid">
                  {sectoral.map((r) => (
                    <label key={r.code} className="mf-checkbox" title={r.description ?? ''}>
                      <input type="checkbox" disabled={!canWrite} checked={draft.regulation_codes.includes(r.code)}
                        onChange={(e) => setD({ regulation_codes: e.target.checked ? [...draft.regulation_codes, r.code] : draft.regulation_codes.filter((c) => c !== r.code) })} />
                      {r.icon} {r.name}
                    </label>
                  ))}
                  {!sectoral.length && <span className="activity-time">No hay regulaciones sectoriales activas.</span>}
                </div>
                {regFields.length > 0 && (
                  <div style={{ marginTop: 12, padding: '8px 12px', borderRadius: 8, background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', fontSize: 12 }}>
                    Estas regulaciones piden campos que no están en la familia: {regFields.map((c) => <code key={c} style={{ marginRight: 6 }}>{attrByCode.get(c)?.name ?? c}</code>)}
                    {regFields.some((c) => !attrByCode.has(c)) && <div className="activity-time" style={{ marginTop: 4 }}>Los que aparecen como código aún no existen como atributo: créalos en Atributos con ese código.</div>}
                    {canWrite && regFields.some((c) => attrByCode.has(c)) && <button className="mini-btn" style={{ marginTop: 6 }} onClick={addRegFields}>+ Añadirlos a la familia</button>}
                  </div>
                )}
              </div>

              <div className="panel">
                <div className="panel-title" style={{ marginBottom: 6 }}>Ejes de variante</div>
                <div className="activity-time" style={{ marginBottom: 10 }}>
                  Atributos que distinguen las variantes de un producto de esta familia (p. ej. talla y color, o contenido en ml). Aparecen preseleccionados al pulsar «+ Añadir variantes» en la ficha.
                </div>
                <div className="mf-checkbox-grid">
                  {draft.attrs.map((d) => attrById.get(d.attribute_id)).filter((a): a is NonNullable<typeof a> => Boolean(a) && ['select', 'text', 'integer', 'decimal'].includes(a!.type)).map((a) => (
                    <label key={a.id} className="mf-checkbox">
                      <input type="checkbox" disabled={!canWrite} checked={draft.variant_axes.includes(a.id)}
                        onChange={(e) => setD({ variant_axes: e.target.checked ? [...draft.variant_axes, a.id] : draft.variant_axes.filter((x) => x !== a.id) })} />
                      {a.name}
                    </label>
                  ))}
                  {!draft.attrs.length && <span className="activity-time">Añade primero atributos a la familia.</span>}
                </div>
              </div>

              <div className="panel">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                  <div className="panel-title" style={{ marginRight: 'auto' }}>Atributos de la familia</div>
                  {canWrite && (
                    <select className="pdp-filter-select" value={addId} onChange={(e) => addAttr(e.target.value)} aria-label="Añadir atributo">
                      <option value="">+ Añadir atributo…</option>
                      {availableByGroup.map(([gid, list]) => (
                        <optgroup key={gid} label={groupName(gid || null)}>
                          {gid && list.length > 1 && <option value={`group:${gid}`}>➕ Todo el grupo ({list.length})</option>}
                          {list.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.code})</option>)}
                        </optgroup>
                      ))}
                    </select>
                  )}
                </div>
                <div className="activity-time" style={{ marginBottom: 8 }}>
                  En la ficha de un producto de esta familia solo se muestran estos atributos (más los que exijan sus regulaciones). «Obligatorio» cuenta para la completitud.
                </div>
                <table className="data-table">
                  <thead><tr><th>Atributo</th><th>Grupo</th><th style={{ width: 110 }}>Obligatorio</th><th style={{ width: 110 }} /></tr></thead>
                  <tbody>
                    {!draft.attrs.length ? (
                      <tr><td colSpan={4} style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 20 }}>Sin atributos. Añádelos con el selector de arriba.</td></tr>
                    ) : draft.attrs.map((d, i) => {
                      const a = attrById.get(d.attribute_id);
                      return (
                        <tr key={d.attribute_id}>
                          <td>{a?.name ?? '—'} <span style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 11, color: 'var(--text-muted)' }}>{a?.code}</span>
                            {a?.status === 'archived' && <span className="tag tag-gray" style={{ marginLeft: 6 }}>Archivado</span>}</td>
                          <td style={{ fontSize: 12 }}>{groupName(a?.group_id ?? null)}</td>
                          <td><input type="checkbox" disabled={!canWrite} checked={d.required} aria-label="Obligatorio"
                            onChange={(e) => setD({ attrs: draft.attrs.map((x, j) => (j === i ? { ...x, required: e.target.checked } : x)) })} /></td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {canWrite && <>
                              <button className="mini-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir">↑</button>{' '}
                              <button className="mini-btn" disabled={i === draft.attrs.length - 1} onClick={() => move(i, 1)} aria-label="Bajar">↓</button>{' '}
                              <button className="mini-btn" onClick={() => setD({ attrs: draft.attrs.filter((_, j) => j !== i) })} aria-label="Quitar">✕</button>
                            </>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      <NewFamilyModal open={creating} onClose={() => setCreating(false)} existing={f.families.map((x) => x.code)}
        onCreate={async (input) => {
          const res = await f.createFamily(input);
          if (!res.error) {
            setCreating(false);
            if (res.id) setActiveId(res.id);
            toast('Familia creada', 'Asígnala a una categoría para que sus productos la hereden.');
          }
          return res.error;
        }} />

      <ConfirmDialog open={Boolean(deleting)} title={`Eliminar «${deleting?.name}»`}
        message={`Sus ${formatNumber(deleting ? f.usage[deleting.id] ?? 0 : 0)} producto(s) pasarán a la familia de su categoría o quedarán sin familia. Los atributos y sus valores no se borran.`}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting) return;
          const err = await f.deleteFamily(deleting.id);
          if (err) toast('No se ha podido eliminar', err, 'error'); else toast('Familia eliminada', deleting.name);
          setDeleting(null);
        }} />
    </div>
  );
}

function NewFamilyModal({ open, existing, onClose, onCreate }: {
  open: boolean; existing: string[]; onClose: () => void;
  onCreate: (input: { name: string; code: string; template: string }) => Promise<string | null>;
}) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [template, setTemplate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(''); setCode(''); setCodeTouched(false); setTemplate(''); setError(null);
  }, [open]);

  async function submit() {
    const c = code.trim();
    if (!name.trim()) return setError('Escribe un nombre.');
    if (!/^[a-z0-9_]+$/.test(c)) return setError('Código: solo minúsculas, números y _.');
    if (existing.includes(c)) return setError('Ya existe una familia con ese código.');
    setBusy(true);
    const err = await onCreate({ name: name.trim(), code: c, template });
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <Modal open={open} onClose={() => !busy && onClose()} width={600} title="Nueva familia" subtitle="Empieza vacía o desde una plantilla"
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          <button className="btn-secondary" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Creando…' : 'Crear familia'}</button>
        </>
      }>
      <div className="modal-grid-2">
        <div className="mf-group"><label className="mf-label" htmlFor="nf-name">Nombre *</label>
          <input className="mf-input" id="nf-name" autoFocus value={name} placeholder="Ej: Perfumería"
            onChange={(e) => { setName(e.target.value); if (!codeTouched) setCode(slug(e.target.value)); }} /></div>
        <div className="mf-group"><label className="mf-label" htmlFor="nf-code">Código *</label>
          <input className="mf-input" id="nf-code" value={code} onChange={(e) => { setCode(e.target.value.toLowerCase()); setCodeTouched(true); }} /></div>
      </div>
      <div className="modal-section-title">Plantilla</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {FAMILY_TEMPLATES.map((t) => (
          <label key={t.id} className="mf-checkbox" style={{ alignItems: 'flex-start' }}>
            <input type="radio" name="nf-tpl" checked={template === t.id} onChange={() => setTemplate(t.id)} style={{ marginTop: 3 }} />
            <span><strong style={{ fontWeight: 500 }}>{t.label}</strong><div className="activity-time" style={{ fontSize: 11 }}>{t.hint}</div></span>
          </label>
        ))}
      </div>
      <div className="activity-time" style={{ marginTop: 10, fontSize: 11 }}>Los atributos de la plantilla que ya tengas se reutilizan; los que falten se crean. Después puedes cambiar todo.</div>
    </Modal>
  );
}
