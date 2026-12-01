'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useCategories, type ImportRow } from '@/hooks/useCategories';
import { useFamilyList } from '@/hooks/useFamilies';
import { useToast } from '@/hooks/useToast';
import { ModulePageHeader } from '@/components/layout/ModulePageHeader';
import { Modal } from '@/components/ui/Modal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CategoryFormModal } from '@/components/categories/CategoryFormModal';
import { CAT_STATUSES, depthFirst, normalize, type Category, type CategoryInput } from '@/lib/categories';
import { downloadCsv, parseCsv, toCsv } from '@/lib/csv';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const CSV_HEADERS = ['codigo', 'nombre', 'descripcion', 'arbol', 'codigo_padre', 'nivel', 'productos', 'estado'];

function StatusTag({ status }: { status: Category['status'] }) {
  const s = CAT_STATUSES.find((x) => x.value === status)!;
  return <span className={cn('tag', s.tag)}>{s.label}</span>;
}

export function CategoriesModule({ canWrite }: { canWrite: boolean }) {
  const toast = useToast();
  const {
    categories, trees, productCounts, loading, error,
    createCategory, updateCategory, deleteCategory, createTree, deleteTree, importRows,
  } = useCategories();
  const families = useFamilyList();
  /** Familia propia o heredada de la categoría superior más cercana. */
  const familyOf = (c: Category): { name: string; inherited: boolean } | null => {
    let cur: Category | undefined = c;
    for (let i = 0; cur && i < 50; i++) {
      if (cur.family_id) {
        const name = families.find((f) => f.id === cur!.family_id)?.name;
        return name ? { name, inherited: cur.id !== c.id } : null;
      }
      cur = categories.find((p) => p.id === cur!.parent_id);
    }
    return null;
  };

  const [activeTree, setActiveTree] = useState<string>('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [level, setLevel] = useState('all');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [ioOpen, setIoOpen] = useState(false);
  const [newTreeOpen, setNewTreeOpen] = useState(false);
  const [newTreeName, setNewTreeName] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [viewing, setViewing] = useState<Category | null>(null);
  const [toDelete, setToDelete] = useState<Category | null>(null);
  const [treeToDelete, setTreeToDelete] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Árbol activo por defecto: el primero
  useEffect(() => {
    if (trees.length && !trees.some((t) => t.id === activeTree)) setActiveTree(trees[0].id);
  }, [trees, activeTree]);

  // Cerrar el menú de import/export al hacer clic fuera
  useEffect(() => {
    if (!ioOpen) return;
    const close = () => setIoOpen(false);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [ioOpen]);

  const inTree = useMemo(() => categories.filter((c) => c.tree_id === activeTree), [categories, activeTree]);
  const ordered = useMemo(() => depthFirst(inTree), [inTree]);
  const childrenOf = (id: string) => inTree.filter((c) => c.parent_id === id);
  const filtering = Boolean(search.trim()) || status !== 'all' || level !== 'all';

  const visible = useMemo(() => {
    const q = normalize(search);
    if (filtering) {
      return ordered.filter((c) => {
        if (status !== 'all' && c.status !== status) return false;
        if (level !== 'all' && (level === '4' ? c.level < 4 : c.level !== Number(level))) return false;
        if (q && !normalize(c.name).includes(q) && !normalize(c.code).includes(q)) return false;
        return true;
      });
    }
    // Sin filtros: respeta los nodos plegados
    const hidden = new Set<string>();
    return ordered.filter((c) => {
      if (c.parent_id && (hidden.has(c.parent_id) || collapsed.has(c.parent_id))) {
        hidden.add(c.id);
        return false;
      }
      return true;
    });
  }, [ordered, search, status, level, filtering, collapsed]);

  const parentName = (c: Category) => categories.find((p) => p.id === c.parent_id)?.name ?? '—';
  const count = (id: string) => productCounts[id] ?? 0;
  const maxLevel = inTree.reduce((m, c) => Math.max(m, c.level), 0);
  const emptyCount = inTree.filter((c) => count(c.id) === 0).length;
  const treeName = trees.find((t) => t.id === activeTree)?.name ?? '';

  function toggle(id: string) {
    setCollapsed((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function changeTree(id: string) {
    setActiveTree(id);
    setSearch('');
    setStatus('all');
    setLevel('all');
  }

  async function handleSave(input: CategoryInput) {
    const err = editing ? await updateCategory(editing.id, input) : await createCategory(input);
    if (!err) {
      setFormOpen(false);
      const tree = trees.find((t) => t.id === input.tree_id)?.name;
      toast(editing ? 'Categoría actualizada' : 'Categoría creada',
        editing ? `"${input.name}" guardada correctamente.` : `"${input.name}" añadida al árbol "${tree}".`);
      if (input.tree_id !== activeTree) setActiveTree(input.tree_id);
    }
    return err;
  }

  function askDelete(c: Category) {
    const kids = childrenOf(c.id).length;
    if (kids) return toast('No se puede eliminar', `"${c.name}" tiene ${kids} subcategoría(s). Elimínalas o muévelas primero.`, 'error');
    setToDelete(c);
  }

  async function handleDelete() {
    if (!toDelete) return;
    setBusy(true);
    const err = await deleteCategory(toDelete.id);
    setBusy(false);
    if (err) toast('No se ha podido eliminar', err, 'error');
    else toast('Categoría eliminada', `"${toDelete.name}" eliminada correctamente.`);
    setToDelete(null);
  }

  async function handleCreateTree() {
    const name = newTreeName.trim();
    if (!name) return;
    if (trees.some((t) => normalize(t.name) === normalize(name))) return toast('Árbol duplicado', `Ya existe "${name}".`, 'error');
    const { id, error } = await createTree(name);
    if (error) return toast('No se ha podido crear el árbol', error, 'error');
    setNewTreeName('');
    setNewTreeOpen(false);
    if (id) changeTree(id);
    toast('Árbol creado', `"${name}" está listo para añadir categorías.`);
  }

  async function handleDeleteTree() {
    if (!treeToDelete) return;
    setBusy(true);
    const err = await deleteTree(treeToDelete.id);
    setBusy(false);
    if (err) toast('No se ha podido eliminar el árbol', err, 'error');
    else toast('Árbol eliminado', `"${treeToDelete.name}" y sus categorías se han eliminado.`);
    setTreeToDelete(null);
  }

  function handleExport() {
    setIoOpen(false);
    const rows = ordered.map((c) => [
      c.code, c.name, c.description ?? '', treeName,
      categories.find((p) => p.id === c.parent_id)?.code ?? '', c.level, count(c.id), c.status,
    ]);
    const content = toCsv(CSV_HEADERS, rows) +
      '\n\n# Para importar nuevas categorías añade filas con: codigo;nombre;descripcion;arbol;codigo_padre;;;estado' +
      '\n# "nivel" y "productos" se calculan solos. estado: active | draft | archived';
    downloadCsv(`categorias-${normalize(treeName).replace(/\s+/g, '-') || 'arbol'}.csv`, content);
    toast('CSV exportado', `Árbol "${treeName}" exportado. Rellena y vuelve a importar.`);
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast('Archivo demasiado grande', 'El máximo es 10 MB.', 'error');
    const { headers, rows } = parseCsv(await file.text());
    const col = (name: string) => headers.indexOf(name);
    if (col('codigo') < 0 || col('nombre') < 0) {
      return toast('Formato no válido', 'El CSV debe tener al menos las columnas "codigo" y "nombre". Exporta la plantilla para ver el formato.', 'error');
    }
    const get = (r: string[], name: string) => (col(name) >= 0 ? r[col(name)] ?? '' : '');
    const parsed: ImportRow[] = rows.map((r) => ({
      code: get(r, 'codigo'), name: get(r, 'nombre'), description: get(r, 'descripcion'),
      tree: get(r, 'arbol') || treeName, parentCode: get(r, 'codigo_padre'), status: get(r, 'estado'),
    }));
    if (!parsed.length) return toast('CSV vacío', 'No se han encontrado filas para importar.', 'error');
    setBusy(true);
    const { added, skipped } = await importRows(parsed, file.name, activeTree);
    setBusy(false);
    const detail = skipped.length
      ? ` ${skipped.length} omitida(s): ${skipped.slice(0, 3).map((s) => `${s.code} (${s.reason})`).join(', ')}${skipped.length > 3 ? '…' : ''}`
      : '';
    toast('Importación completada', `${added} categoría(s) añadidas.${detail}`, skipped.length && !added ? 'error' : 'info');
  }

  return (
    <div className={cn('page', !canWrite && 'pim-readonly')}>
      <ModulePageHeader icon="◫" iconBg="rgba(6,182,212,0.12)" title="Categorías & Taxonomías"
        subtitle="Gestión de jerarquías y clasificación del catálogo"
        actions={
          <>
            <span className="pim-readonly-badge">👁 Solo lectura</span>
            <div className="cat-io-wrap">
              <button className="btn-secondary" onClick={(e) => { e.stopPropagation(); setIoOpen((o) => !o); }} disabled={busy}>
                {busy ? 'Importando…' : '⇅ Importar / Exportar'}
              </button>
              <div className={cn('cat-io-dropdown', ioOpen && 'open')}>
                <div className="cat-io-item" onClick={handleExport}>↓ Exportar plantilla CSV</div>
                {canWrite && <div className="cat-io-item" onClick={() => { setIoOpen(false); fileRef.current?.click(); }}>↑ Importar CSV</div>}
              </div>
              <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={handleImport} />
            </div>
            {canWrite && (
              <button className="btn-primary" disabled={!trees.length} onClick={() => { setEditing(null); setFormOpen(true); }}>
                + Nueva categoría
              </button>
            )}
          </>
        } />

      <div className="cat-header-top">
        <div className="cat-tree-pills">
          {trees.map((t) => (
            <span className="cat-tree-pill-wrap" key={t.id}>
              <button className={cn('cat-tree-pill', t.id === activeTree && 'active', canWrite && trees.length > 1 && 'has-delete')}
                onClick={() => changeTree(t.id)}>{t.name}</button>
              {canWrite && trees.length > 1 && (
                <button className="cat-tree-pill-delete" title="Eliminar árbol" aria-label={`Eliminar árbol ${t.name}`}
                  onClick={() => setTreeToDelete({ id: t.id, name: t.name })}>✕</button>
              )}
            </span>
          ))}
        </div>
        {canWrite && !newTreeOpen && (
          <button className="cat-tree-pill-add" onClick={() => setNewTreeOpen(true)}>+ Nuevo árbol</button>
        )}
        {canWrite && (
          <div className={cn('new-tree-form', newTreeOpen && 'visible')}>
            <input className="new-tree-input" placeholder="Nombre del árbol…" maxLength={40} value={newTreeName} autoFocus
              onChange={(e) => setNewTreeName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleCreateTree(); if (e.key === 'Escape') setNewTreeOpen(false); }} />
            <button className="mini-btn-confirm btn-primary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={handleCreateTree}>Crear</button>
            <button className="mini-btn" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => { setNewTreeOpen(false); setNewTreeName(''); }}>✕</button>
          </div>
        )}
      </div>

      <div className="stats-row">
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--info)' }}>{inTree.length}</div><div className="stat-chip-lbl">Categorías</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--success)' }}>{maxLevel}</div><div className="stat-chip-lbl">Niveles máximos</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--accent)' }}>{trees.length}</div><div className="stat-chip-lbl">Árboles</div></div>
        <div className="stat-chip"><div className="stat-chip-val" style={{ color: 'var(--warning)' }}>{emptyCount}</div><div className="stat-chip-lbl">Sin productos</div></div>
      </div>

      <div className="cat-search-bar">
        <input className="cat-search-input" placeholder="Buscar por nombre o código…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="cat-filter-select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Estado">
          <option value="all">Todos los estados</option>
          <option value="active">Activa</option>
          <option value="draft">Borrador</option>
          <option value="archived">Archivada</option>
        </select>
        <select className="cat-filter-select" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Nivel">
          <option value="all">Todos los niveles</option>
          <option value="1">Nivel 1</option>
          <option value="2">Nivel 2</option>
          <option value="3">Nivel 3</option>
          <option value="4">Nivel 4+</option>
        </select>
        <span className="cat-results-info">
          {visible.length === inTree.length ? `${inTree.length} categorías` : `${visible.length} de ${inTree.length}`}
        </span>
      </div>

      {error ? (
        <div className="table-empty-state" style={{ color: 'var(--danger)' }}>No se han podido cargar las categorías: {error}</div>
      ) : (
        <div className="cat-table-wrap">
          <div className="cat-list-header">
            <div>Código</div><div>Nombre</div><div>Niv.</div><div>Productos</div><div>Categoría padre</div><div>Estado</div><div />
          </div>
          {loading ? (
            <div className="cat-empty">Cargando categorías…</div>
          ) : visible.length === 0 ? (
            <div className="cat-empty">
              {inTree.length === 0 ? 'Este árbol aún no tiene categorías. Crea la primera con "+ Nueva categoría" o importa un CSV.' : 'No hay categorías que coincidan con los filtros.'}
            </div>
          ) : (
            visible.map((c) => {
              const kids = childrenOf(c.id).length;
              return (
                <div className="cat-list-row" key={c.id}>
                  <div><span className="cat-code">{c.code}</span></div>
                  <div style={{ paddingLeft: 14 + (filtering ? 0 : (c.level - 1) * 16) }}>
                    {!filtering && (kids ? (
                      <button className="cat-toggle" onClick={() => toggle(c.id)} aria-label={collapsed.has(c.id) ? 'Desplegar' : 'Plegar'}>
                        {collapsed.has(c.id) ? '▸' : '▾'}
                      </button>
                    ) : <span className="cat-toggle-spacer" />)}
                    {c.level > 1 && !kids ? '└ ' : ''}{c.name}
                    {kids > 0 && <span style={{ color: 'var(--text-muted)', fontSize: 11 }}> · {kids}</span>}
                    {(() => {
                      const fam = familyOf(c);
                      return fam && (
                        <span className="attr-tag" style={{ marginLeft: 6, fontSize: 10, opacity: fam.inherited ? 0.55 : 1 }}
                          title={fam.inherited ? 'Familia heredada de la categoría superior' : 'Familia de producto'}>◆ {fam.name}</span>
                      );
                    })()}
                  </div>
                  <div><span className="cat-level-badge">N{c.level}</span></div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{formatNumber(count(c.id))}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{parentName(c)}</div>
                  <div><StatusTag status={c.status} /></div>
                  <div className="cat-actions">
                    <button className="mini-btn" onClick={() => setViewing(c)}>Ver</button>
                    {canWrite && <button className="mini-btn" onClick={() => { setEditing(c); setFormOpen(true); }}>Editar</button>}
                    {canWrite && <button className="mini-btn" onClick={() => askDelete(c)}>Eliminar</button>}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      <CategoryFormModal families={families} open={formOpen} category={editing} categories={categories} trees={trees} activeTreeId={activeTree}
        onClose={() => setFormOpen(false)} onSave={handleSave} />

      <Modal open={Boolean(viewing)} onClose={() => setViewing(null)} width={560} borderColor="rgba(6,182,212,0.25)"
        title={viewing?.name ?? ''} subtitle={viewing ? `Vista de solo lectura — ${viewing.code}` : ''}>
        {viewing && (
          <>
            <div className="view-row"><span className="view-label">Código</span><span className="view-val"><code className="cat-code">{viewing.code}</code></span></div>
            <div className="view-row"><span className="view-label">Nombre</span><span className="view-val">{viewing.name}</span></div>
            <div className="view-row"><span className="view-label">Descripción</span><span className="view-val" style={{ color: 'var(--text-secondary)' }}>{viewing.description || '—'}</span></div>
            <div className="view-row"><span className="view-label">Árbol</span><span className="view-val">{trees.find((t) => t.id === viewing.tree_id)?.name}</span></div>
            <div className="view-row"><span className="view-label">Categoría padre</span><span className="view-val">{parentName(viewing)}</span></div>
            <div className="view-row"><span className="view-label">Nivel</span><span className="view-val"><span className="cat-level-badge">N{viewing.level}</span></span></div>
            <div className="view-row"><span className="view-label">Subcategorías</span><span className="view-val">{childrenOf(viewing.id).length}</span></div>
            <div className="view-row"><span className="view-label">Productos</span><span className="view-val">{formatNumber(count(viewing.id))}</span></div>
            <div className="view-row"><span className="view-label">Estado</span><span className="view-val"><StatusTag status={viewing.status} /></span></div>
          </>
        )}
      </Modal>

      <ConfirmDialog open={Boolean(toDelete)} busy={busy} title="Eliminar categoría"
        onCancel={() => setToDelete(null)} onConfirm={handleDelete}
        message={toDelete && (
          <>
            ¿Eliminar la categoría <strong style={{ color: 'var(--text-primary)' }}>{toDelete.name}</strong> ({toDelete.code})?
            {count(toDelete.id) > 0 && <><br /><br /><span style={{ color: 'var(--warning)' }}>Sus {count(toDelete.id)} producto(s) se quedarán sin categoría.</span></>}
            <br /><br />Esta acción no se puede deshacer.
          </>
        )} />

      <ConfirmDialog open={Boolean(treeToDelete)} busy={busy} title="Eliminar árbol"
        onCancel={() => setTreeToDelete(null)} onConfirm={handleDeleteTree}
        message={treeToDelete && (
          <>
            ¿Eliminar el árbol <strong style={{ color: 'var(--text-primary)' }}>{treeToDelete.name}</strong>?
            <br /><br /><span style={{ color: 'var(--warning)' }}>
              Se eliminarán sus {categories.filter((c) => c.tree_id === treeToDelete.id).length} categoría(s). Los productos no se borran: se quedarán sin categoría.
            </span>
            <br /><br />Esta acción no se puede deshacer.
          </>
        )} />
    </div>
  );
}
