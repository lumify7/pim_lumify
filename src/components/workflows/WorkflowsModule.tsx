'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { TemplateFormModal } from '@/components/workflows/TemplateFormModal';
import { StartWorkflowModal } from '@/components/workflows/StartWorkflowModal';
import { WorkflowDetailModal } from '@/components/workflows/WorkflowDetailModal';
import { useCurrentUser } from '@/hooks/useCurrentUser';
import { useProductSearch } from '@/hooks/useProductSearch';
import { useToast } from '@/hooks/useToast';
import { useWorkflows } from '@/hooks/useWorkflows';
import { formatNumber, timeAgo } from '@/lib/format';
import { PRIORITY, STATUS, isMine, isOverdue, type Workflow, type WorkflowTemplate } from '@/lib/workflows';
import { cn } from '@/lib/utils';

type View = 'active' | 'mine' | 'closed' | 'all';

export function WorkflowsModule({ canRead, canWrite }: { canRead: boolean; canWrite: boolean }) {
  const user = useCurrentUser();
  const toast = useToast();
  const params = useSearchParams();
  const wf = useWorkflows();
  const searchProducts = useProductSearch();
  const [tab, setTab] = useState<'workflows' | 'templates'>('workflows');
  const [view, setView] = useState<View>(canRead ? 'active' : 'mine');
  const [templateFilter, setTemplateFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [startOpen, setStartOpen] = useState(false);
  const [editingTpl, setEditingTpl] = useState<{ template: WorkflowTemplate | null } | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'workflow'; item: Workflow } | { kind: 'template'; item: WorkflowTemplate } | null>(null);

  // Enlace directo: /workflows?abrir=<id>
  useEffect(() => {
    const id = params.get('abrir');
    if (id) setOpenId(id);
  }, [params]);

  const personName = (id: string | null) => wf.people.find((p) => p.id === id)?.name ?? null;
  const roleName = (id: string | null) => wf.roles.find((r) => r.id === id)?.name ?? null;

  const list = useMemo(() => {
    const term = search.trim().toLowerCase();
    return wf.workflows.filter((w) => {
      if (view === 'active' && w.completed_at) return false;
      if (view === 'closed' && !w.completed_at) return false;
      if (view === 'mine' && !isMine(w, user.id, user.role.id)) return false;
      if (templateFilter !== 'all' && w.template_id !== templateFilter) return false;
      if (term && ![w.name, w.product?.sku ?? '', w.product?.name ?? '', w.current_stage ?? ''].some((x) => x.toLowerCase().includes(term))) return false;
      return true;
    });
  }, [wf.workflows, view, templateFilter, search, user.id, user.role.id]);

  async function startMany(templateId: string, productIds: (string | null)[], opts: Parameters<typeof wf.start>[2]) {
    const errors: string[] = [];
    let lastId: string | null = null;
    for (const pid of productIds) {
      const res = await wf.start(templateId, pid, opts);
      if (res.error) errors.push(res.error);
      else lastId = res.id ?? null;
    }
    const ok = productIds.length - errors.length;
    if (!ok) return errors[0] ?? null;
    toast(ok === 1 ? 'Workflow iniciado' : `${ok} workflows iniciados`, errors.length ? `${errors.length} no se han podido iniciar: ${errors[0]}` : 'La primera etapa ya está asignada.', errors.length ? 'error' : 'info');
    if (ok === 1 && lastId) setOpenId(lastId);
    return null;
  }

  const open = wf.workflows.find((w) => w.id === openId) ?? null;
  const s = wf.stats;

  return (
    <div className={cn('page', !canWrite && 'pim-readonly')}>
      <ModulePageHeader icon="⊹" iconBg="rgba(139,92,246,0.12)" title="Workflows"
        subtitle="Flujos de aprobación y ciclo de vida del producto"
        actions={
          <>
            <span className="pim-readonly-badge">👁 Solo lectura</span>
            <button className={cn('btn-secondary', view === 'mine' && tab === 'workflows' && 'active')} onClick={() => { setTab('workflows'); setView(view === 'mine' && canRead ? 'active' : 'mine'); }}>
              {view === 'mine' && tab === 'workflows' && canRead ? 'Ver todos' : `Ver mis tareas${s?.mine ? ` (${s.mine})` : ''}`}
            </button>
            {canWrite && <button className="btn-primary" onClick={() => setStartOpen(true)}>+ Nuevo workflow</button>}
          </>
        } />

      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: '#8b5cf6' }}>{formatNumber(s?.active ?? 0)}</div><div className="stat-chip-lbl">Activos</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--warning)' }}>{formatNumber(s?.mine ?? 0)}</div><div className="stat-chip-lbl">Mis tareas</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{formatNumber(s?.completed ?? 0)}</div><div className="stat-chip-lbl">Completados</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--danger)' }}>{formatNumber(s?.blocked ?? 0)}</div><div className="stat-chip-lbl">Bloqueados</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--danger)' }}>{formatNumber(s?.overdue ?? 0)}</div><div className="stat-chip-lbl">Vencidos</div></div>
      </div>

      {canRead && (
        <div className="ie-tabs">
          <button className={cn('ie-tab', tab === 'workflows' && 'active')} onClick={() => setTab('workflows')}>Workflows</button>
          <button className={cn('ie-tab', tab === 'templates' && 'active')} onClick={() => setTab('templates')}>Plantillas ({wf.templates.length})</button>
        </div>
      )}

      {wf.error && <div className="mf-error" style={{ marginBottom: 12 }}>{wf.error}</div>}

      {tab === 'workflows' ? (
        <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
            {(canRead ? (['active', 'mine', 'closed', 'all'] as View[]) : (['mine'] as View[])).map((v) => (
              <button key={v} className={cn('pdp-lang-option', view === v && 'active')} style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => setView(v)}>
                {v === 'active' ? 'En curso' : v === 'mine' ? 'Mis tareas' : v === 'closed' ? 'Cerrados' : 'Todos'}
              </button>
            ))}
            {wf.templates.length > 0 && (
              <select className="pdp-filter-select" value={templateFilter} onChange={(e) => setTemplateFilter(e.target.value)} aria-label="Filtrar por plantilla">
                <option value="all">Todas las plantillas</option>
                {wf.templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
            <input className="mf-input" style={{ maxWidth: 260, marginLeft: 'auto' }} placeholder="Buscar por producto, SKU o etapa…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          <div className="pdp-table-wrap" style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ minWidth: 820 }}>
              <thead><tr><th>Workflow</th><th>Producto</th><th>Etapa actual</th><th>Asignado a</th><th>Prioridad</th><th>Estado</th><th>Vence</th></tr></thead>
              <tbody>
                {wf.loading ? (
                  <tr><td colSpan={7} style={{ color: 'var(--text-muted)' }}>Cargando…</td></tr>
                ) : !list.length ? (
                  <tr><td colSpan={7} style={{ color: 'var(--text-muted)', textAlign: 'center', padding: 28 }}>
                    {view === 'mine' ? 'No tienes tareas pendientes. 🎉' : !wf.workflows.length ? 'Aún no hay workflows. Crea una plantilla y empieza el primero.' : 'No hay workflows con estos filtros.'}
                  </td></tr>
                ) : list.map((w) => (
                  <tr key={w.id} style={{ cursor: 'pointer' }} onClick={() => setOpenId(w.id)}>
                    <td style={{ fontWeight: 500 }}>{w.name}</td>
                    <td>{w.product ? <><code style={{ fontFamily: 'var(--font-dm-mono)', fontSize: 10, color: 'var(--accent)' }}>{w.product.sku}</code> {w.product.name}</> : <span style={{ color: 'var(--text-muted)' }}>—</span>}</td>
                    <td>{w.current_stage}{!w.completed_at && <span style={{ color: 'var(--text-muted)', fontSize: 11 }}> · {w.stage_index + 1}/{w.stages.length}</span>}</td>
                    <td>{w.completed_at ? '—' : personName(w.assigned_to) ?? (w.assigned_role ? roleName(w.assigned_role) : 'Cualquiera')}
                      {isMine(w, user.id, user.role.id) && <span className="tag tag-amber" style={{ marginLeft: 6, fontSize: 9 }}>Tú</span>}</td>
                    <td><span className={cn('tag', PRIORITY[w.priority].tag)}>{PRIORITY[w.priority].label}</span></td>
                    <td><span className={cn('tag', STATUS[w.status].tag)}>{STATUS[w.status].label}</span></td>
                    <td style={{ color: isOverdue(w) ? 'var(--danger)' : 'var(--text-muted)', fontSize: 12 }}>
                      {w.completed_at ? timeAgo(w.completed_at) : w.stage_due_at ? (isOverdue(w) ? '⏰ ' : '') + new Date(w.stage_due_at).toLocaleDateString('es-ES') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', marginBottom: 12 }}>
            {canWrite && <button className="btn-primary" style={{ marginLeft: 'auto' }} onClick={() => setEditingTpl({ template: null })}>+ Nueva plantilla</button>}
          </div>
          {!wf.templates.length ? (
            <div className="panel" style={{ textAlign: 'center', padding: 28 }}>
              <div style={{ fontWeight: 500, marginBottom: 6 }}>Aún no hay plantillas</div>
              <div className="activity-time" style={{ marginBottom: 12 }}>Una plantilla define las etapas del flujo, quién aprueba cada una y qué se exige.</div>
              {canWrite && <button className="btn-primary" onClick={() => setEditingTpl({ template: null })}>Crear la primera</button>}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 12 }}>
              {wf.templates.map((t) => {
                const running = wf.workflows.filter((w) => w.template_id === t.id && !w.completed_at).length;
                return (
                  <div key={t.id} className="ie-cat-card" style={{ cursor: 'default', display: 'flex', flexDirection: 'column', gap: 8, opacity: t.is_active ? 1 : 0.6 }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ flex: 1 }}>
                        <div className="ie-cat-card-name">{t.name}</div>
                        {t.description && <div className="ie-cat-card-meta">{t.description}</div>}
                      </div>
                      {!t.is_active && <span className="tag tag-gray">Inactiva</span>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {t.stages.map((st, i) => (
                        <span key={i}>{i > 0 && ' → '}<strong>{st.name}</strong>{st.role_id || st.user_id ? <span style={{ color: 'var(--text-muted)' }}> ({personName(st.user_id ?? null) ?? roleName(st.role_id ?? null)})</span> : null}</span>
                      ))}
                    </div>
                    <div className="ie-cat-card-meta">
                      {t.trigger === 'product_created' ? 'Automático al crear producto' : 'Manual'} · {t.on_complete === 'publish' ? 'publica al terminar' : 'sin acción final'} · {running} en curso
                    </div>
                    {canWrite && (
                      <div style={{ display: 'flex', gap: 6, marginTop: 'auto' }}>
                        <button className="mini-btn" onClick={() => setEditingTpl({ template: t })}>✎ Editar</button>
                        <button className="mini-btn" onClick={() => setConfirm({ kind: 'template', item: t })}>🗑</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <WorkflowDetailModal workflow={open} people={wf.people} roles={wf.roles} canManage={canWrite}
        onClose={() => setOpenId(null)} act={wf.act} events={wf.events} onDelete={(w) => setConfirm({ kind: 'workflow', item: w })} />

      <StartWorkflowModal open={startOpen} templates={wf.templates} searchProducts={searchProducts}
        onClose={() => setStartOpen(false)} onStart={startMany} />

      <TemplateFormModal open={Boolean(editingTpl)} template={editingTpl?.template ?? null} roles={wf.roles} people={wf.people}
        onClose={() => setEditingTpl(null)}
        onSave={async (input, id) => {
          const err = await wf.saveTemplate(input, id);
          if (!err) toast(id ? 'Plantilla actualizada' : 'Plantilla creada', input.name);
          return err;
        }} />

      <ConfirmDialog open={Boolean(confirm)}
        title={confirm?.kind === 'template' ? `Eliminar la plantilla "${confirm.item.name}"` : `Eliminar el workflow "${confirm?.item.name}"`}
        message={confirm?.kind === 'template'
          ? 'Los workflows ya iniciados con ella se conservan. Si solo quieres dejar de usarla, desactívala.'
          : 'Se borrará el workflow y su historial. Esta acción no se puede deshacer.'}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          if (!confirm) return;
          const err = confirm.kind === 'template' ? await wf.deleteTemplate(confirm.item.id) : await wf.deleteWorkflow(confirm.item.id);
          if (err) toast('No se ha podido eliminar', err, 'error');
          else {
            toast('Eliminado', confirm.item.name);
            if (confirm.kind === 'workflow') setOpenId(null);
          }
          setConfirm(null);
        }} />
    </div>
  );
}
