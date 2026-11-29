'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import {
  ATTRIBUTE_TYPES, CODE_PATTERN, LEVELS, STATUSES, hasOptions, slugifyCode,
  type Attribute, type AttributeGroup, type AttributeInput, type AttributeOption, type ChannelRef,
} from '@/lib/attributes';

const EMPTY: AttributeInput = {
  code: '', name: '', description: '', type: 'text', level: 'product', status: 'draft', group_id: null,
  is_required: false, is_filterable: false, is_pdp_visible: false, is_exportable: true, is_localizable: false,
  all_channels: true, options: [], channel_ids: [],
};

export function AttributeFormModal({
  open, attribute, groups, channels, defaultGroupId, existingCodes, onClose, onSave,
}: {
  open: boolean;
  attribute: Attribute | null;          // null = crear
  groups: AttributeGroup[];
  channels: ChannelRef[];
  defaultGroupId: string | null;
  existingCodes: string[];
  onClose: () => void;
  onSave: (input: AttributeInput) => Promise<string | null>;
}) {
  const [form, setForm] = useState<AttributeInput>(EMPTY);
  const [codeTouched, setCodeTouched] = useState(false);
  const [optValue, setOptValue] = useState('');
  const [optLabel, setOptLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(attribute);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setOptValue('');
    setOptLabel('');
    if (attribute) {
      const { id: _i, sort_order: _s, regulation: _r, ...rest } = attribute;
      setForm({ ...rest, description: rest.description ?? '' });
      setCodeTouched(true);
    } else {
      setForm({ ...EMPTY, group_id: defaultGroupId ?? groups[0]?.id ?? null });
      setCodeTouched(false);
    }
  }, [open, attribute, defaultGroupId, groups]);

  const set = <K extends keyof AttributeInput>(key: K, value: AttributeInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  function onNameChange(name: string) {
    setForm((f) => ({ ...f, name, code: !isEdit && !codeTouched ? slugifyCode(name) : f.code }));
  }

  function addOption() {
    const value = optValue.trim();
    if (!value) return;
    if (form.options.some((o) => o.value === value)) {
      setError(`Ya existe una opción con el valor "${value}".`);
      return;
    }
    set('options', [...form.options, { value, label: optLabel.trim() || value }]);
    setOptValue('');
    setOptLabel('');
    setError(null);
  }

  function toggleChannel(id: string) {
    set('channel_ids', form.channel_ids.includes(id) ? form.channel_ids.filter((c) => c !== id) : [...form.channel_ids, id]);
  }

  async function submit() {
    const name = form.name.trim();
    const code = form.code.trim();
    if (!name) return setError('El nombre del atributo no puede estar vacío.');
    if (!code) return setError('El código del atributo no puede estar vacío.');
    if (!CODE_PATTERN.test(code)) return setError('El código solo puede tener minúsculas, números y guion bajo (ej: color_primario).');
    if (!isEdit && existingCodes.includes(code)) return setError(`Ya existe un atributo con el código "${code}".`);
    if (hasOptions(form.type) && form.options.length === 0) return setError('Añade al menos una opción de valor para este tipo.');

    setSaving(true);
    const err = await onSave({
      ...form,
      name,
      code,
      description: form.description?.trim() || null,
      options: hasOptions(form.type) ? form.options : ([] as AttributeOption[]),
      channel_ids: form.all_channels ? [] : form.channel_ids,
    });
    setSaving(false);
    if (err) setError(err);
  }

  return (
    <Modal open={open} onClose={onClose}
      title={isEdit ? 'Editar atributo' : 'Nuevo atributo'}
      subtitle={isEdit ? attribute!.code : 'Los campos obligatorios están marcados con *'}
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          <button className="btn-secondary" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn-primary" onClick={submit} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
        </>
      }>
      <div className="modal-section-title">Identificación</div>
      <div className="modal-grid-2">
        <div className="mf-group">
          <label className="mf-label" htmlFor="mf-name">Nombre *</label>
          <input className="mf-input" id="mf-name" placeholder="Ej: Color primario" value={form.name}
            onChange={(e) => onNameChange(e.target.value)} autoFocus />
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="mf-code">Código *</label>
          <input className="mf-input" id="mf-code" placeholder="Ej: color_primario" value={form.code}
            readOnly={isEdit} style={isEdit ? { opacity: 0.6 } : undefined}
            onChange={(e) => { setCodeTouched(true); set('code', e.target.value.toLowerCase()); }} />
          {isEdit && <span className="mf-hint">El código no se puede cambiar: lo usan importaciones y canales.</span>}
        </div>
      </div>
      <div className="modal-grid-1" style={{ marginTop: 14 }}>
        <div className="mf-group">
          <label className="mf-label" htmlFor="mf-desc">Descripción interna</label>
          <textarea className="mf-textarea" id="mf-desc" placeholder="Descripción para el equipo interno..."
            value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} />
        </div>
      </div>

      <div className="modal-section-title">Clasificación</div>
      <div className="modal-grid-2">
        <div className="mf-group">
          <label className="mf-label" htmlFor="mf-type">Tipo de dato *</label>
          <select className="mf-select" id="mf-type" value={form.type} onChange={(e) => set('type', e.target.value as AttributeInput['type'])}>
            {ATTRIBUTE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="mf-group">Grupo *</label>
          <select className="mf-select" id="mf-group" value={form.group_id ?? ''} onChange={(e) => set('group_id', e.target.value || null)}>
            <option value="">Sin grupo</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="mf-level">Nivel</label>
          <select className="mf-select" id="mf-level" value={form.level} onChange={(e) => set('level', e.target.value as AttributeInput['level'])}>
            {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="mf-state">Estado</label>
          <select className="mf-select" id="mf-state" value={form.status} onChange={(e) => set('status', e.target.value as AttributeInput['status'])}>
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
      </div>

      {hasOptions(form.type) && (
        <>
          <div className="modal-section-title">Opciones de valor</div>
          <div className="attr-options-list">
            {form.options.length === 0 ? (
              <div className="attr-options-empty">Sin opciones todavía. Añade la primera abajo.</div>
            ) : (
              form.options.map((o, i) => (
                <div className="attr-option-row" key={o.value}>
                  <span className="opt-value">{o.value}</span>
                  <span className="opt-label">{o.label}</span>
                  <button className="opt-remove" title="Eliminar" type="button"
                    onClick={() => set('options', form.options.filter((_, j) => j !== i))}>✕</button>
                </div>
              ))
            )}
          </div>
          <div className="attr-option-add">
            <input placeholder="Valor interno (ej: azul_marino)" value={optValue} onChange={(e) => setOptValue(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOption(); } }} />
            <input placeholder="Etiqueta visible (ej: Azul marino)" value={optLabel} onChange={(e) => setOptLabel(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOption(); } }} />
            <button className="attr-option-add-btn" type="button" onClick={addOption}>+ Añadir</button>
          </div>
        </>
      )}

      <div className="modal-section-title">Propiedades</div>
      <div className="mf-checkbox-grid">
        {([
          ['is_required', 'Obligatorio'],
          ['is_filterable', 'Filtrable'],
          ['is_pdp_visible', 'Visible en PDP'],
          ['is_exportable', 'Exportable'],
          ['is_localizable', 'Traducible'],
        ] as const).map(([key, label]) => (
          <label className="mf-checkbox" key={key}>
            <input type="checkbox" checked={form[key]} onChange={(e) => set(key, e.target.checked)} /> {label}
          </label>
        ))}
      </div>

      <div className="modal-section-title">Canales visibles</div>
      <label className="mf-all-channels-toggle">
        <input type="checkbox" checked={form.all_channels} onChange={(e) => set('all_channels', e.target.checked)} />
        <span>Visible en todos los canales</span>
      </label>
      {channels.length === 0 ? (
        <div className="mf-hint">Aún no hay canales. Cuando los crees en el módulo Canales podrás elegirlos aquí.</div>
      ) : (
        <div className="mf-channel-list" style={form.all_channels ? { opacity: 0.4, pointerEvents: 'none' } : undefined}>
          {channels.map((c) => (
            <span key={c.id} className={form.channel_ids.includes(c.id) ? 'mf-channel-chip selected' : 'mf-channel-chip'}
              onClick={() => toggleChannel(c.id)} role="checkbox" aria-checked={form.channel_ids.includes(c.id)}>
              {c.name}
            </span>
          ))}
        </div>
      )}
    </Modal>
  );
}
