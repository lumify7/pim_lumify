'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import type { MappingProfile, ProfileInput, SourceField } from '@/hooks/useMapping';
import { localeName } from '@/lib/locales';
import { TEMPLATES, autoMatch, type Rule, type TemplateId } from '@/lib/mapping';
import { cn } from '@/lib/utils';

/** Alta y ajustes de un perfil de mapping (canal o configuración libre). */
export function ProfileModal({
  open, profile, channels, categories, locales, attributes, onClose, onSave,
}: {
  open: boolean;
  profile: MappingProfile | null;      // null = nuevo
  channels: { id: string; name: string }[];
  categories: { id: string; parent_id: string | null; name: string; code: string }[];
  locales: string[];
  attributes: SourceField[];
  onClose: () => void;
  onSave: (input: ProfileInput, id?: string) => Promise<{ id?: string; error: string | null }>;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [template, setTemplate] = useState<TemplateId>('google');
  const [channelId, setChannelId] = useState('');
  const [locale, setLocale] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [onlyPublished, setOnlyPublished] = useState(false);
  const [blockPublish, setBlockPublish] = useState(false);
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setName(profile?.name ?? '');
    setDescription(profile?.description ?? '');
    setTemplate(profile?.template ?? 'google');
    setChannelId(profile?.channel_id ?? '');
    setLocale(profile?.locale ?? locales[0]);
    setCategoryId(profile?.category_id ?? '');
    setOnlyPublished(profile?.only_published ?? false);
    setBlockPublish(profile?.block_publish ?? false);
    setActive(profile?.is_active ?? true);
  }, [open, profile, locales]);

  async function submit() {
    if (!name.trim()) return setError('Ponle un nombre al perfil.');
    if (blockPublish && !channelId) return setError('Para bloquear publicaciones el perfil debe estar vinculado a un canal.');
    setBusy(true);
    let target_fields = profile?.target_fields ?? TEMPLATES[template].fields;
    let rules: Record<string, Rule> = profile?.rules ?? {};
    if (!profile) {
      // Propuesta inicial: emparejamientos de confianza alta o media
      target_fields = TEMPLATES[template].fields.map((f) => ({ ...f }));
      for (const m of autoMatch(target_fields.map((f) => f.key), attributes.map((a) => ({ code: a.code, name: a.name })).concat([{ code: 'sku', name: 'SKU' }, { code: 'nombre', name: 'Nombre' }, { code: 'categoria', name: 'Categoría' }]))) {
        if (m.source && m.confidence !== 'low') rules[m.target] = { mode: 'direct', source: m.source };
      }
      if (template === 'shopify') rules.handle = { mode: 'formula', formula: 'SLUGIFY(nombre)' };
      if (template === 'google' || template === 'meta') {
        rules.condition = { mode: 'fixed', value: 'new' };
        rules.availability = { mode: 'fixed', value: template === 'google' ? 'in_stock' : 'in stock' };
      }
      rules = { ...rules };
    }
    const res = await onSave({
      name: name.trim(), description: description.trim() || null, template, channel_id: channelId || null,
      locale: locale || null, category_id: categoryId || null, only_published: onlyPublished,
      target_fields, rules, block_publish: blockPublish, is_active: active,
    }, profile?.id);
    setBusy(false);
    if (res.error) setError(res.error);
    else onClose();
  }

  return (
    <Modal open={open} onClose={() => !busy && onClose()} width={720}
      title={profile ? 'Ajustes del perfil' : 'Nueva configuración de readiness'}
      subtitle="Qué pide el destino, para qué productos y en qué idioma"
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          <button className="btn-secondary" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Guardando…' : profile ? 'Guardar' : 'Crear perfil'}</button>
        </>
      }>
      {!profile && (
        <>
          <div className="modal-section-title" style={{ marginTop: 0 }}>Destino</div>
          <div className="ie-cat-grid">
            {(Object.keys(TEMPLATES) as TemplateId[]).map((t) => (
              <div key={t} role="button" tabIndex={0} className={cn('ie-cat-card', template === t && 'selected')}
                onClick={() => setTemplate(t)} onKeyDown={(e) => e.key === 'Enter' && setTemplate(t)}>
                <div className="ie-cat-card-name">{TEMPLATES[t].icon} {TEMPLATES[t].label}</div>
                <div className="ie-cat-card-meta">{t === 'custom' ? TEMPLATES[t].description : `${TEMPLATES[t].fields.length} campos · ${TEMPLATES[t].description}`}</div>
              </div>
            ))}
          </div>
          <div className="mf-hint" style={{ marginTop: 6 }}>Después podrás añadir, quitar o cambiar campos y requisitos en cualquier plantilla.</div>
        </>
      )}

      <div className="modal-section-title">Datos del perfil</div>
      <div className="modal-grid-2">
        <div className="mf-group"><label className="mf-label" htmlFor="mp-name">Nombre *</label>
          <input className="mf-input" id="mp-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={template === 'custom' ? 'Ej: Catálogo impreso B2B' : `Ej: ${TEMPLATES[template].label} · Textil`} /></div>
        <div className="mf-group"><label className="mf-label" htmlFor="mp-desc">Descripción</label>
          <input className="mf-input" id="mp-desc" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
        <div className="mf-group"><label className="mf-label" htmlFor="mp-channel">Canal vinculado (opcional)</label>
          <select className="mf-select" id="mp-channel" value={channelId} onChange={(e) => setChannelId(e.target.value)}>
            <option value="">— Ninguno (configuración libre) —</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></div>
        <div className="mf-group"><label className="mf-label" htmlFor="mp-locale">Idioma de los textos</label>
          <select className="mf-select" id="mp-locale" value={locale} onChange={(e) => setLocale(e.target.value)}>
            {locales.map((l) => <option key={l} value={l}>{l} · {localeName(l)}</option>)}
          </select></div>
        <div className="mf-group" style={{ gridColumn: '1 / -1' }}><label className="mf-label" htmlFor="mp-cat">Productos incluidos</label>
          <select className="mf-select" id="mp-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Todo el catálogo</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name} (y subcategorías)</option>)}
          </select></div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
        <label className="mf-checkbox"><input type="checkbox" checked={onlyPublished} onChange={(e) => setOnlyPublished(e.target.checked)} /> Solo productos en estado «Publicado»</label>
        <label className="mf-checkbox" style={{ opacity: channelId ? 1 : 0.5 }}>
          <input type="checkbox" checked={blockPublish} disabled={!channelId} onChange={(e) => setBlockPublish(e.target.checked)} />
          Impedir publicar en el canal los productos que no estén listos
        </label>
        {profile && <label className="mf-checkbox"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Perfil activo</label>}
      </div>
    </Modal>
  );
}
