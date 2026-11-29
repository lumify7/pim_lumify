'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import type { CategoryOption } from '@/hooks/useProducts';

export function ProductCreateModal({
  open, categories, onClose, onCreate,
}: {
  open: boolean;
  categories: CategoryOption[];
  onClose: () => void;
  onCreate: (input: { sku: string; name: string; category_id: string | null }) => Promise<string | null>;
}) {
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) { setSku(''); setName(''); setCategory(''); setError(null); }
  }, [open]);

  async function submit() {
    if (!sku.trim()) return setError('El SKU no puede estar vacío.');
    if (!name.trim()) return setError('El nombre no puede estar vacío.');
    setSaving(true);
    const err = await onCreate({ sku: sku.trim(), name: name.trim(), category_id: category || null });
    setSaving(false);
    if (err) setError(err);
  }

  return (
    <Modal open={open} onClose={onClose} width={660} borderColor="rgba(59,130,246,0.25)"
      title="Nuevo producto" subtitle="Se crea en borrador. Después completa la ficha en el editor."
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          <button className="btn-secondary" onClick={onClose} disabled={saving}>Cancelar</button>
          <button className="btn-primary" onClick={submit} disabled={saving}>{saving ? 'Creando…' : 'Crear y abrir ficha'}</button>
        </>
      }>
      <div className="modal-section-title">Identificación</div>
      <div className="modal-grid-2">
        <div className="mf-group">
          <label className="mf-label" htmlFor="pf-sku">SKU *</label>
          <input className="mf-input" id="pf-sku" placeholder="Ej: PRD-00812" value={sku} autoFocus
            onChange={(e) => setSku(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
        </div>
        <div className="mf-group">
          <label className="mf-label" htmlFor="pf-name">Nombre *</label>
          <input className="mf-input" id="pf-name" placeholder="Nombre comercial del producto" value={name}
            onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
        </div>
      </div>
      <div className="modal-grid-1" style={{ marginTop: 14 }}>
        <div className="mf-group">
          <label className="mf-label" htmlFor="pf-cat">Categoría</label>
          <select className="mf-select" id="pf-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">— Sin categoría —</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.tree_name ? `${c.tree_name} › ` : ''}{'  '.repeat(c.level - 1)}{c.name}</option>
            ))}
          </select>
        </div>
      </div>
    </Modal>
  );
}
