'use client';

import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import {
  CAT_STATUSES, depthFirst, descendantIds, suggestCode,
  type Category, type CategoryInput, type CategoryTree,
} from '@/lib/categories';

export function CategoryFormModal({
  open, category, categories, trees, activeTreeId, families, onClose, onSave,
}: {
  families: { id: string; name: string }[];
  open: boolean;
  category: Category | null;     // null = crear
  categories: Category[];
  trees: CategoryTree[];
  activeTreeId: string;
  onClose: () => void;
  onSave: (input: CategoryInput) => Promise<string | null>;
}) {
  const isEdit = Boolean(category);
  const [form, setForm] = useState<CategoryInput>({ code: '', name: '', description: '', tree_id: activeTreeId, parent_id: null, status: 'draft' });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (category) {
      setForm({
        code: category.code, name: category.name, description: category.description ?? '',
        tree_id: category.tree_id, parent_id: category.parent_id, status: category.status, family_id: category.family_id,
      });
    } else {
      setForm({ code: suggestCode(categories), name: '', description: '', tree_id: activeTreeId, parent_id: null, status: 'draft' });
    }
  }, [open, category, categories, activeTreeId]);

  // Posibles padres: mismo árbol, excluyendo la propia categoría y su rama (evita ciclos)
  const parents = useMemo(() => {
    const excluded = category ? descendantIds(categories, category.id) : new Set<string>();
    return depthFirst(categories.filter((c) => c.tree_id === form.tree_id && !excluded.has(c.id)));
  }, [categories, category, form.tree_id]);

  // Familia que heredaría de sus categorías superiores
  const inheritedFamily = useMemo(() => {
    let pid = form.parent_id;
    for (let i = 0; pid && i < 50; i++) {
      const p = categories.find((c) => c.id === pid);
      if (!p) break;
      if (p.family_id) return families.find((f) => f.id === p.family_id)?.name ?? null;
      pid = p.parent_id;
    }
    return null;
  }, [form.parent_id, categories, families]);

  const hasChildren = Boolean(category && categories.some((c) => c.parent_id === category.id));
  const set = <K extends keyof CategoryInput>(k: K, v: CategoryInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit() {
    const code = form.code.trim();
    const name = form.name.trim();
    if (!code) return setError('El código no puede estar vacío.');
    if (!name) return setError('El nombre no puede estar vacío.');
    if (!isEdit && categories.some((c) => c.code.toLowerCase() === code.toLowerCase())) {
      return setError(`Ya existe una categoría con el código "${code}".`);
    }
    setSaving(true);
    const err = await onSave({ ...form, code, name, description: form.description?.trim() || null });
    setSaving(false);
    if (err) setError(err);
  }

  return (
    <Modal open={open} onClose={onClose} width={560} borderColor="rgba(6,182,212,0.25)"
      title={isEdit ? 'Editar categoría' : 'Nueva categoría'}
      subtitle={isEdit ? category!.code : 'Los campos obligatorios están marcados con *'}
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
          <label className="mf-label" htmlFor="cf-code">Código *</label>
          <input className="mf-input" id="cf-code" placeholder="Ej: CAT-030" value={form.code}
            readOnly={isEdit} style={isEdit ? { opacity: 0.6 } : undefined}
            onChange={(e) => set('code', e.target.value.toUpperCase())} />
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="cf-name">Nombre *</label>
          <input className="mf-input" id="cf-name" placeholder="Nombre de la categoría" value={form.name}
            onChange={(e) => set('name', e.target.value)} autoFocus />
        </div>
      </div>
      <div className="mf-group" style={{ marginTop: 12 }}>
        <label className="mf-label" htmlFor="cf-desc">Descripción</label>
        <textarea className="mf-textarea" id="cf-desc" placeholder="Descripción de la categoría…"
          value={form.description ?? ''} onChange={(e) => set('description', e.target.value)} />
      </div>

      <div className="modal-section-title">Jerarquía</div>
      <div className="modal-grid-2">
        <div className="mf-group">
          <label className="mf-label" htmlFor="cf-tree">Árbol *</label>
          <select className="mf-select" id="cf-tree" value={form.tree_id}
            onChange={(e) => setForm((f) => ({ ...f, tree_id: e.target.value, parent_id: null }))}>
            {trees.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          {isEdit && hasChildren && form.tree_id !== category!.tree_id && (
            <span className="mf-hint">Sus subcategorías se moverán con ella al nuevo árbol.</span>
          )}
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="cf-parent">Categoría padre</label>
          <select className="mf-select" id="cf-parent" value={form.parent_id ?? ''} onChange={(e) => set('parent_id', e.target.value || null)}>
            <option value="">— Sin padre (nivel 1) —</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>{'  '.repeat(p.level - 1)}{p.name} ({p.code})</option>
            ))}
          </select>
        </div>
      </div>

      <div className="modal-section-title">Familia de producto</div>
      <div className="mf-group">
        <select className="mf-select" id="cf-family" aria-label="Familia" value={form.family_id ?? ''} onChange={(e) => set('family_id', e.target.value || null)}>
          <option value="">{inheritedFamily ? `Heredar de la categoría padre (${inheritedFamily})` : '— Sin familia —'}</option>
          {families.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <span className="mf-hint">Los productos de esta categoría (y de sus subcategorías sin familia propia) usarán sus atributos y regulaciones. Una ficha puede indicar otra.</span>
      </div>

      <div className="modal-section-title">Configuración</div>
      <div className="modal-grid-2">
        <div className="mf-group">
          <label className="mf-label" htmlFor="cf-status">Estado</label>
          <select className="mf-select" id="cf-status" value={form.status} onChange={(e) => set('status', e.target.value as CategoryInput['status'])}>
            {CAT_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div className="mf-group">
          <span className="mf-label">Nivel</span>
          <span className="mf-hint" style={{ paddingTop: 10 }}>
            Se calcula automáticamente según la categoría padre.
          </span>
        </div>
      </div>
    </Modal>
  );
}
