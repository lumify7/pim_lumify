'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import type { Person, RoleRef, TemplateInput } from '@/hooks/useWorkflows';
import { CHECKS, PRIORITY, starterTemplate, validateTemplate, type Stage, type WorkflowPriority, type WorkflowTemplate } from '@/lib/workflows';
import { cn } from '@/lib/utils';

const EMPTY: TemplateInput = {
  name: '', description: '', trigger: 'manual', on_complete: 'none', default_priority: 'normal', is_active: true,
  stages: [{ name: '' }],
};

export function TemplateFormModal({
  open, template, roles, people, onClose, onSave,
}: {
  open: boolean;
  template: WorkflowTemplate | null;
  roles: RoleRef[];
  people: Person[];
  onClose: () => void;
  onSave: (input: TemplateInput, id?: string) => Promise<string | null>;
}) {
  const [form, setForm] = useState<TemplateInput>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (template) {
      const { id: _i, updated_at: _u, ...rest } = template;
      setForm({ ...rest, description: rest.description ?? '' });
    } else setForm(EMPTY);
  }, [open, template]);

  const set = <K extends keyof TemplateInput>(k: K, v: TemplateInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setStage = (i: number, patch: Partial<Stage>) => set('stages', form.stages.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...form.stages];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set('stages', next);
  };

  async function submit() {
    const err = validateTemplate(form);
    if (err) return setError(err);
    setSaving(true);
    const res = await onSave({ ...form, name: form.name.trim(), description: form.description?.trim() || null }, template?.id);
    setSaving(false);
    if (res) setError(res);
    else onClose();
  }

  return (
    <Modal open={open} onClose={onClose} width={780} title={template ? 'Editar plantilla' : 'Nueva plantilla de workflow'}
      subtitle="Define las etapas, quién aprueba cada una y qué se exige"
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          {!template && <button className="btn-secondary" style={{ marginRight: error ? 0 : 'auto' }} onClick={() => setForm({ ...starterTemplate(roles), description: starterTemplate(roles).description })}>Usar ejemplo</button>}
          <button className="btn-secondary" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn-primary" onClick={submit} disabled={saving}>{saving ? 'Guardando…' : 'Guardar plantilla'}</button>
        </>
      }>
      <div className="modal-grid-2">
        <div className="mf-group">
          <label className="mf-label" htmlFor="wt-name">Nombre *</label>
          <input className="mf-input" id="wt-name" autoFocus placeholder="Ej: Lanzamiento de producto" value={form.name} onChange={(e) => set('name', e.target.value)} />
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="wt-desc">Descripción</label>
          <input className="mf-input" id="wt-desc" placeholder="Para qué sirve" value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} />
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="wt-trigger">Cuándo empieza</label>
          <select className="mf-select" id="wt-trigger" value={form.trigger} onChange={(e) => set('trigger', e.target.value as TemplateInput['trigger'])}>
            <option value="manual">Manualmente</option>
            <option value="product_created">Automáticamente al crear un producto</option>
          </select>
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="wt-complete">Al aprobar la última etapa</label>
          <select className="mf-select" id="wt-complete" value={form.on_complete} onChange={(e) => set('on_complete', e.target.value as TemplateInput['on_complete'])}>
            <option value="none">No hacer nada más</option>
            <option value="publish">Publicar el producto</option>
          </select>
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="wt-priority">Prioridad por defecto</label>
          <select className="mf-select" id="wt-priority" value={form.default_priority} onChange={(e) => set('default_priority', e.target.value as WorkflowPriority)}>
            {(Object.keys(PRIORITY) as WorkflowPriority[]).map((p) => <option key={p} value={p}>{PRIORITY[p].label}</option>)}
          </select>
        </div>
        <label className="mf-checkbox" style={{ alignSelf: 'end', paddingBottom: 8 }}>
          <input type="checkbox" checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)} /> Plantilla activa
        </label>
      </div>

      <div className="modal-section-title">Etapas · {form.stages.length}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {form.stages.map((s, i) => (
          <div key={i} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, background: 'var(--bg-surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <span className="ie-step-num" style={{ flexShrink: 0 }}>{i + 1}</span>
              <input className="mf-input" placeholder={`Nombre de la etapa ${i + 1}`} value={s.name} onChange={(e) => setStage(i, { name: e.target.value })} aria-label={`Nombre de la etapa ${i + 1}`} />
              <button type="button" className="mini-btn" disabled={i === 0} onClick={() => move(i, -1)} title="Subir">↑</button>
              <button type="button" className="mini-btn" disabled={i === form.stages.length - 1} onClick={() => move(i, 1)} title="Bajar">↓</button>
              <button type="button" className="mini-btn" disabled={form.stages.length === 1} onClick={() => set('stages', form.stages.filter((_, j) => j !== i))} title="Quitar etapa">✕</button>
            </div>
            <div className="modal-grid-2" style={{ gridTemplateColumns: '1fr 1fr 110px' }}>
              <div className="mf-group">
                <label className="mf-label">Rol responsable</label>
                <select className="mf-select" value={s.role_id ?? ''} onChange={(e) => setStage(i, { role_id: e.target.value || null })}>
                  <option value="">— Cualquiera con permiso —</option>
                  {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </div>
              <div className="mf-group">
                <label className="mf-label">o persona concreta</label>
                <select className="mf-select" value={s.user_id ?? ''} onChange={(e) => setStage(i, { user_id: e.target.value || null })}>
                  <option value="">— Nadie en concreto —</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="mf-group">
                <label className="mf-label">Plazo (días)</label>
                <input className="mf-input" type="number" min={0} max={365} value={s.sla_days ?? ''}
                  onChange={(e) => setStage(i, { sla_days: e.target.value === '' ? null : Math.round(Number(e.target.value)) })} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
              <span className="mf-hint">Para aprobar exige:</span>
              {CHECKS.map((c) => {
                const on = s.checks?.includes(c.value);
                return (
                  <span key={c.value} className={cn('mf-channel-chip', on && 'selected')}
                    onClick={() => setStage(i, { checks: on ? s.checks!.filter((x) => x !== c.value) : [...(s.checks ?? []), c.value] })}>{c.label}</span>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <button type="button" className="add-group-btn" style={{ marginTop: 10 }} disabled={form.stages.length >= 12}
        onClick={() => set('stages', [...form.stages, { name: '' }])}>+ Añadir etapa</button>
      <div className="mf-hint" style={{ marginTop: 8 }}>
        Si eliges una persona, la etapa le llega a ella; si no, a cualquier usuario con ese rol. Los cambios en la plantilla no afectan a los workflows ya iniciados.
      </div>
    </Modal>
  );
}
