'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { ProductPicker } from '@/components/dam/DamParts';
import type { ProductRef } from '@/hooks/useDam';
import { PRIORITY, type WorkflowPriority, type WorkflowTemplate } from '@/lib/workflows';

export function StartWorkflowModal({
  open, templates, fixedProduct, searchProducts, onClose, onStart,
}: {
  open: boolean;
  templates: WorkflowTemplate[];
  fixedProduct?: ProductRef;
  searchProducts: (q: string) => Promise<ProductRef[]>;
  onClose: () => void;
  onStart: (templateId: string, productIds: (string | null)[], opts: { priority?: WorkflowPriority; due?: string | null; comment?: string }) => Promise<string | null>;
}) {
  const active = templates.filter((t) => t.is_active);
  const [templateId, setTemplateId] = useState('');
  const [products, setProducts] = useState<ProductRef[]>([]);
  const [priority, setPriority] = useState<WorkflowPriority | ''>('');
  const [due, setDue] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTemplateId(active[0]?.id ?? '');
    setProducts(fixedProduct ? [fixedProduct] : []);
    setPriority('');
    setDue('');
    setComment('');
    setError(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const tpl = active.find((t) => t.id === templateId);

  async function submit() {
    if (!templateId) return setError('Elige una plantilla.');
    setBusy(true);
    const err = await onStart(templateId, products.length ? products.map((p) => p.id) : [null], {
      priority: priority || undefined, due: due || null, comment,
    });
    setBusy(false);
    if (err) setError(err);
    else onClose();
  }

  return (
    <Modal open={open} onClose={() => !busy && onClose()} width={620} title="Nuevo workflow"
      subtitle={fixedProduct ? `${fixedProduct.sku} · ${fixedProduct.name}` : 'Inicia un flujo de aprobación'}
      footer={
        <>
          {error && <span className="mf-error" style={{ marginRight: 'auto' }}>{error}</span>}
          <button className="btn-secondary" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="btn-primary" onClick={submit} disabled={busy || !templateId}>
            {busy ? 'Iniciando…' : products.length > 1 ? `▶ Iniciar ${products.length} workflows` : '▶ Iniciar workflow'}
          </button>
        </>
      }>
      {!active.length ? (
        <div className="mf-hint">No hay plantillas activas. Crea una en la pestaña «Plantillas».</div>
      ) : (
        <>
          <div className="mf-group">
            <label className="mf-label" htmlFor="sw-tpl">Plantilla *</label>
            <select className="mf-select" id="sw-tpl" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              {active.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.stages.length} etapas</option>)}
            </select>
            {tpl && <span className="mf-hint">{tpl.stages.map((s) => s.name).join(' → ')}{tpl.on_complete === 'publish' ? ' → publicar' : ''}</span>}
          </div>
          {!fixedProduct && (
            <div className="mf-group" style={{ marginTop: 12 }}>
              <label className="mf-label">Productos</label>
              <ProductPicker selected={products} onChange={setProducts} search={searchProducts} disabled={busy} />
              <span className="mf-hint">Se inicia un workflow por producto. Sin producto, queda como tarea general.</span>
            </div>
          )}
          <div className="modal-grid-2" style={{ marginTop: 12 }}>
            <div className="mf-group">
              <label className="mf-label" htmlFor="sw-pri">Prioridad</label>
              <select className="mf-select" id="sw-pri" value={priority} onChange={(e) => setPriority(e.target.value as WorkflowPriority | '')}>
                <option value="">Por defecto ({tpl ? PRIORITY[tpl.default_priority].label : '—'})</option>
                {(Object.keys(PRIORITY) as WorkflowPriority[]).map((p) => <option key={p} value={p}>{PRIORITY[p].label}</option>)}
              </select>
            </div>
            <div className="mf-group">
              <label className="mf-label" htmlFor="sw-due">Fecha límite (opcional)</label>
              <input className="mf-input" id="sw-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </div>
          </div>
          <div className="mf-group" style={{ marginTop: 12 }}>
            <label className="mf-label" htmlFor="sw-comment">Comentario inicial</label>
            <textarea className="mf-textarea" id="sw-comment" style={{ minHeight: 60 }} placeholder="Contexto para quien recibe la primera etapa" value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
        </>
      )}
    </Modal>
  );
}
