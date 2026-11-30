'use client';

import Link from 'next/link';
import { useState } from 'react';
import { StartWorkflowModal } from '@/components/workflows/StartWorkflowModal';
import { useToast } from '@/hooks/useToast';
import { useWorkflows } from '@/hooks/useWorkflows';
import { timeAgo } from '@/lib/format';
import { PRIORITY, STATUS, isOverdue } from '@/lib/workflows';
import { cn } from '@/lib/utils';

/** Pestaña «Workflows» de la ficha: flujos del producto e inicio de uno nuevo. */
export function ProductWorkflowsTab({ product, canStart }: { product: { id: string; sku: string; name: string }; canStart: boolean }) {
  const toast = useToast();
  const wf = useWorkflows(product.id);
  const [startOpen, setStartOpen] = useState(false);

  return (
    <>
      {canStart && (
        <div style={{ display: 'flex', marginBottom: 14 }}>
          <button className="btn-primary" onClick={() => setStartOpen(true)}>▶ Iniciar workflow</button>
        </div>
      )}
      {wf.loading ? <div className="mf-hint">Cargando…</div> : !wf.workflows.length ? (
        <div className="mf-hint">Este producto no tiene workflows. {canStart ? 'Inicia uno para coordinar su revisión y aprobación.' : ''}</div>
      ) : (
        <div style={{ border: '1px solid var(--border)', borderRadius: 8 }}>
          {wf.workflows.map((w) => (
            <Link key={w.id} href={`/workflows?abrir=${w.id}`}
              style={{ display: 'grid', gridTemplateColumns: '1fr 180px 90px 110px', gap: 10, alignItems: 'center', padding: '10px 12px', borderBottom: '1px solid var(--border)', fontSize: 12, color: 'inherit', textDecoration: 'none' }}>
              <div>
                <div style={{ fontWeight: 500 }}>{w.name}</div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Iniciado {timeAgo(w.created_at).toLowerCase()}</div>
              </div>
              <div>
                {w.current_stage}{!w.completed_at && <span style={{ color: 'var(--text-muted)' }}> · {w.stage_index + 1}/{w.stages.length}</span>}
                {isOverdue(w) && <span style={{ color: 'var(--danger)' }}> ⏰</span>}
              </div>
              <span><span className={cn('tag', PRIORITY[w.priority].tag)}>{PRIORITY[w.priority].label}</span></span>
              <span><span className={cn('tag', STATUS[w.status].tag)}>{STATUS[w.status].label}</span></span>
            </Link>
          ))}
        </div>
      )}
      <StartWorkflowModal open={startOpen} templates={wf.templates} fixedProduct={product} searchProducts={async () => []}
        onClose={() => setStartOpen(false)}
        onStart={async (templateId, _ids, opts) => {
          const res = await wf.start(templateId, product.id, opts);
          if (res.error) return res.error;
          toast('Workflow iniciado', product.sku);
          return null;
        }} />
    </>
  );
}
