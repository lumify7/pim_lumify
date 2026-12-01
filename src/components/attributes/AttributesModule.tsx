'use client';

import { useMemo, useState } from 'react';
import { useAttributes } from '@/hooks/useAttributes';
import { useToast } from '@/hooks/useToast';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { AttributeFormModal } from '@/components/attributes/AttributeFormModal';
import { AttributeViewModal } from '@/components/attributes/AttributeViewModal';
import { AttributesNav } from '@/components/attributes/AttributesNav';
import { AttributeTags, StatusBadge } from '@/components/attributes/AttributeBadges';
import { exportAttributesCsv, normalizeTerm, type Attribute, type AttributeInput } from '@/lib/attributes';
import { cn } from '@/lib/utils';

type Filters = {
  search: string;
  status: 'all' | Attribute['status'];
  level: 'all' | Attribute['level'];
  required: boolean;
  filterable: boolean;
  pdp: boolean;
  exportable: boolean;
  channel: string; // 'all' | 'all_channels' | channel id
};

const NO_FILTERS: Filters = {
  search: '', status: 'all', level: 'all', required: false, filterable: false, pdp: false, exportable: false, channel: 'all',
};

const NO_GROUP = '__none__';

export function AttributesModule({ canWrite }: { canWrite: boolean }) {
  const toast = useToast();
  const {
    attributes, groups, channels, usage, loading, error,
    createAttribute, updateAttribute, deleteAttribute, createGroup, deleteGroup,
  } = useAttributes();

  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [groupsHidden, setGroupsHidden] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDam, setNewGroupDam] = useState(false);

  const [editing, setEditing] = useState<Attribute | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [viewing, setViewing] = useState<Attribute | null>(null);
  const [toDelete, setToDelete] = useState<Attribute | null>(null);
  const [groupToDelete, setGroupToDelete] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setFilters((f) => ({ ...f, [k]: v }));

  const filtered = useMemo(() => {
    const q = normalizeTerm(filters.search);
    return attributes.filter((a) => {
      if (groupFilter === NO_GROUP ? a.group_id !== null : groupFilter !== 'all' && a.group_id !== groupFilter) return false;
      if (filters.status !== 'all' && a.status !== filters.status) return false;
      if (filters.level !== 'all' && a.level !== filters.level) return false;
      if (filters.required && !a.is_required) return false;
      if (filters.filterable && !a.is_filterable) return false;
      if (filters.pdp && !a.is_pdp_visible) return false;
      if (filters.exportable && !a.is_exportable) return false;
      if (filters.channel === 'all_channels' && !a.all_channels) return false;
      if (filters.channel !== 'all' && filters.channel !== 'all_channels' && (a.all_channels || !a.channel_ids.includes(filters.channel))) return false;
      if (q && !normalizeTerm(a.name).includes(q) && !normalizeTerm(a.code).includes(q)) return false;
      return true;
    });
  }, [attributes, filters, groupFilter]);

  const countByGroup = (id: string | null) => attributes.filter((a) => a.group_id === id).length;
  const ungrouped = countByGroup(null);

  function channelLabel(a: Attribute) {
    if (a.all_channels) return 'Todos los canales';
    const names = a.channel_ids.map((id) => channels.find((c) => c.id === id)?.name).filter(Boolean);
    return names.length ? names.join(', ') : '—';
  }

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(a: Attribute) {
    setEditing(a);
    setFormOpen(true);
  }

  async function handleSave(input: AttributeInput) {
    const err = editing ? await updateAttribute(editing.id, input) : await createAttribute(input);
    if (!err) {
      setFormOpen(false);
      toast(editing ? 'Atributo actualizado' : 'Atributo creado',
        editing ? `"${input.name}" se ha guardado correctamente.` : `"${input.name}" se ha añadido correctamente como ${input.status}.`);
    }
    return err;
  }

  async function handleDelete() {
    if (!toDelete) return;
    setBusy(true);
    const err = await deleteAttribute(toDelete.id);
    setBusy(false);
    if (err) {
      toast('No se ha podido eliminar', err, 'error');
    } else {
      toast('Atributo eliminado', `"${toDelete.name}" se ha eliminado.`);
    }
    setToDelete(null);
  }

  async function handleCreateGroup() {
    const name = newGroupName.trim();
    if (!name) return;
    if (groups.some((g) => normalizeTerm(g.name) === normalizeTerm(name))) {
      toast('Grupo duplicado', `Ya existe un grupo llamado "${name}".`, 'error');
      return;
    }
    const err = await createGroup(name, newGroupDam ? 'asset' : 'product');
    if (err) return toast('No se ha podido crear el grupo', err, 'error');
    toast('Grupo creado', `"${name}" ya está disponible.`);
    setNewGroupName('');
    setNewGroupDam(false);
    setNewGroupOpen(false);
  }

  async function handleDeleteGroup() {
    if (!groupToDelete) return;
    setBusy(true);
    const err = await deleteGroup(groupToDelete.id);
    setBusy(false);
    if (err) toast('No se ha podido eliminar el grupo', err, 'error');
    else {
      toast('Grupo eliminado', `Sus atributos han pasado a "Sin grupo".`);
      if (groupFilter === groupToDelete.id) setGroupFilter('all');
    }
    setGroupToDelete(null);
  }

  function resetFilters() {
    setFilters(NO_FILTERS);
    setGroupFilter('all');
    toast('Filtros reiniciados', 'La lista vuelve a mostrar todos los atributos.');
  }

  function handleExport() {
    if (!filtered.length) return toast('Sin datos', 'No hay atributos visibles para exportar.');
    exportAttributesCsv(filtered, groups, channels);
    toast('Exportación lista', `${filtered.length} atributo(s) exportados a CSV.`);
  }

  return (
    <div className={cn('page', !canWrite && 'pim-readonly')}>
      <ModulePageHeader icon="◈" iconBg="rgba(99,102,241,0.12)" title="Gestión de Atributos PIM"
        subtitle="Sistema completo de gestión multi-canal con herencia"
        actions={
          <>
            <span className="pim-readonly-badge">👁 Solo lectura</span>
            <button className="toggle-groups-btn" onClick={() => setGroupsHidden((h) => !h)}
              style={groupsHidden ? { color: 'var(--accent)', borderColor: 'var(--border-active)' } : undefined}>
              {groupsHidden ? '◫ Mostrar grupos' : '◫ Grupos'}
            </button>
            {canWrite && <button className="btn-primary" onClick={openCreate}>+ Nuevo atributo</button>}
          </>
        } />
      <AttributesNav active="atributos" />

      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{filtered.length}</div><div className="stat-chip-lbl">Total atributos</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{filtered.filter((a) => a.status === 'active').length}</div><div className="stat-chip-lbl">Activos</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--warning)' }}>{filtered.filter((a) => a.is_required).length}</div><div className="stat-chip-lbl">Obligatorios</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{filtered.filter((a) => a.is_filterable).length}</div><div className="stat-chip-lbl">Filtrables</div></div>
      </div>

      <div className={cn('attributes-layout', groupsHidden && 'groups-hidden')}>
        <aside className="attributes-groups">
          <div className="groups-header"><div className="groups-title">Grupos de atributos</div></div>
          <button className={cn('group-pill', groupFilter === 'all' && 'active')} onClick={() => setGroupFilter('all')}>
            <span className="group-name">Todos los grupos</span>
            <span className="group-count">{attributes.length}</span>
          </button>
          {groups.map((g) => (
            <div className="group-pill-wrap" key={g.id}>
              <button className={cn('group-pill', groupFilter === g.id && 'active')} onClick={() => setGroupFilter(g.id)}>
                <span className="group-name">{g.name}</span>
                {g.scope === 'asset' && <span className="attr-tag" title="Metadatos de activos DAM: no aparecen en la ficha de producto" style={{ fontSize: 9, padding: '0 5px' }}>DAM</span>}
                <span className="group-count">{countByGroup(g.id)}</span>
              </button>
              {canWrite && (
                <button className="group-pill-delete" title="Eliminar grupo" aria-label={`Eliminar grupo ${g.name}`}
                  onClick={() => setGroupToDelete({ id: g.id, name: g.name })}>✕</button>
              )}
            </div>
          ))}
          {ungrouped > 0 && (
            <button className={cn('group-pill', groupFilter === NO_GROUP && 'active')} onClick={() => setGroupFilter(NO_GROUP)}>
              <span className="group-name" style={{ fontStyle: 'italic' }}>Sin grupo</span>
              <span className="group-count">{ungrouped}</span>
            </button>
          )}

          {canWrite && !newGroupOpen && (
            <button className="add-group-btn" onClick={() => setNewGroupOpen(true)}>+ Nuevo grupo</button>
          )}
          {canWrite && (
            <div className={cn('new-group-form', newGroupOpen && 'visible')}>
              <input className="new-group-input" placeholder="Nombre del grupo…" maxLength={40} value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleCreateGroup(); if (e.key === 'Escape') setNewGroupOpen(false); }} />
              <label className="mf-checkbox" style={{ fontSize: 11, margin: '6px 0' }} title="Sus atributos serán metadatos de los activos del DAM y no aparecerán en la ficha de producto">
                <input type="checkbox" checked={newGroupDam} onChange={(e) => setNewGroupDam(e.target.checked)} /> Metadatos DAM
              </label>
              <div className="new-group-actions">
                <button className="mini-btn-confirm" onClick={handleCreateGroup}>Crear</button>
                <button className="mini-btn-cancel" onClick={() => { setNewGroupOpen(false); setNewGroupName(''); }}>✕</button>
              </div>
            </div>
          )}
        </aside>

        <section className="attributes-main">
          <div className="attributes-filters">
            <div className="filter-block">
              <label className="filter-label" htmlFor="attr-filter-search">Búsqueda</label>
              <input id="attr-filter-search" className="module-search" placeholder="Buscar por nombre o código"
                value={filters.search} onChange={(e) => set('search', e.target.value)} />
            </div>
            <div className="filter-block">
              <label className="filter-label" htmlFor="attr-filter-status">Estado</label>
              <select id="attr-filter-status" className="module-select" value={filters.status} onChange={(e) => set('status', e.target.value as Filters['status'])}>
                <option value="all">Todos</option>
                <option value="draft">Draft</option>
                <option value="active">Activo</option>
                <option value="archived">Archivado</option>
              </select>
            </div>
            <div className="filter-block">
              <label className="filter-label" htmlFor="attr-filter-level">Nivel</label>
              <select id="attr-filter-level" className="module-select" value={filters.level} onChange={(e) => set('level', e.target.value as Filters['level'])}>
                <option value="all">Todos</option>
                <option value="product">Product</option>
                <option value="sku">SKU</option>
                <option value="inheritable">Inheritable</option>
              </select>
            </div>
            <div className="filter-block">
              <label className="filter-label" htmlFor="attr-filter-channel">Canal visible</label>
              <select id="attr-filter-channel" className="module-select" value={filters.channel} onChange={(e) => set('channel', e.target.value)}>
                <option value="all">Todos</option>
                <option value="all_channels">Visible en todos los canales</option>
                {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="filter-actions">
              <button className="btn-secondary" onClick={resetFilters}>Limpiar</button>
              <button className="btn-secondary" onClick={handleExport}>CSV</button>
            </div>
            <div className="filter-block" style={{ gridColumn: '1 / -1' }}>
              <span className="filter-label">Propiedades</span>
              <div className="filter-tags">
                {([['required', 'Obligatorio'], ['filterable', 'Filtrable'], ['pdp', 'Visible en PDP'], ['exportable', 'Exportable']] as const).map(([k, label]) => (
                  <label className="filter-tag" key={k}>
                    <input type="checkbox" checked={filters[k]} onChange={(e) => set(k, e.target.checked)} /> {label}
                  </label>
                ))}
              </div>
            </div>
          </div>

          {error ? (
            <div className="table-empty-state" style={{ color: 'var(--danger)' }}>No se han podido cargar los atributos: {error}</div>
          ) : (
            <div className="attributes-grid">
              <div className="attr-list-header">
                <div>Atributo</div><div>Propiedades</div><div>Estado</div><div>Nivel</div><div>Canales</div><div />
              </div>
              {loading ? (
                <div className="loading-row">Cargando atributos…</div>
              ) : filtered.length === 0 ? (
                <div className="loading-row">
                  {attributes.length === 0 ? 'Aún no hay atributos. Crea el primero con "+ Nuevo atributo".' : 'No hay atributos que coincidan con los filtros seleccionados.'}
                </div>
              ) : (
                filtered.map((a) => (
                  <div className="attr-list-row" key={a.id}>
                    <div className="attr-cell-name"><strong>{a.name}</strong><code>{a.code}</code></div>
                    <div className="attr-cell-tags"><AttributeTags attr={a} /></div>
                    <div><StatusBadge status={a.status} /></div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{a.level}</div>
                    <div className="attr-cell-channels">{channelLabel(a)}</div>
                    <div className="attr-cell-actions">
                      <button className="mini-btn" onClick={() => setViewing(a)}>Ver</button>
                      {canWrite && <button className="mini-btn" onClick={() => openEdit(a)}>Editar</button>}
                      {canWrite && <button className="mini-btn" onClick={() => setToDelete(a)}>Eliminar</button>}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      </div>

      <AttributeFormModal open={formOpen} attribute={editing} groups={groups} channels={channels}
        defaultGroupId={groupFilter !== 'all' && groupFilter !== NO_GROUP ? groupFilter : null}
        existingCodes={attributes.map((a) => a.code)}
        onClose={() => setFormOpen(false)} onSave={handleSave} />

      <AttributeViewModal attribute={viewing} groups={groups} channels={channels}
        usage={viewing ? usage[viewing.id] ?? 0 : 0} onClose={() => setViewing(null)} />

      <ConfirmDialog open={Boolean(toDelete)} busy={busy} title="Eliminar atributo"
        onCancel={() => setToDelete(null)} onConfirm={handleDelete}
        message={toDelete && (
          <>
            ¿Seguro que quieres eliminar <strong style={{ color: 'var(--text-primary)' }}>{toDelete.name}</strong> (<code>{toDelete.code}</code>)?
            {(usage[toDelete.id] ?? 0) > 0 && (
              <><br /><br /><span style={{ color: 'var(--warning)' }}>Se borrarán también sus valores en {usage[toDelete.id]} producto(s).</span></>
            )}
            {toDelete.regulation && (
              <><br /><br /><span style={{ color: 'var(--warning)' }}>Este atributo lo usa el motor de compliance ({toDelete.regulation}); si no se puede eliminar, archívalo.</span></>
            )}
            <br /><br />Esta acción no se puede deshacer.
          </>
        )} />

      <ConfirmDialog open={Boolean(groupToDelete)} busy={busy} title="Eliminar grupo"
        onCancel={() => setGroupToDelete(null)} onConfirm={handleDeleteGroup}
        message={groupToDelete && (
          <>
            ¿Eliminar el grupo <strong style={{ color: 'var(--text-primary)' }}>{groupToDelete.name}</strong>?
            {countByGroup(groupToDelete.id) > 0 && <> Sus {countByGroup(groupToDelete.id)} atributo(s) no se borran: pasarán a &quot;Sin grupo&quot;.</>}
          </>
        )} />
    </div>
  );
}
