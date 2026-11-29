import type { Attribute, LifecycleStatus } from '@/lib/attributes';

export function StatusBadge({ status }: { status: LifecycleStatus }) {
  if (status === 'active') return <span className="attribute-badge badge-active">Activo</span>;
  if (status === 'archived') return <span className="attribute-badge badge-archived">Archivado</span>;
  return <span className="attribute-badge badge-draft">Draft</span>;
}

export function AttributeTags({ attr }: { attr: Attribute }) {
  return (
    <>
      <span className="attr-tag">Tipo: {attr.type}</span>
      <span className="attr-tag">Nivel: {attr.level}</span>
      {attr.is_required && <span className="attr-tag attr-tag-flag">Obligatorio</span>}
      {attr.is_filterable && <span className="attr-tag attr-tag-flag">Filtrable</span>}
      {attr.is_pdp_visible && <span className="attr-tag attr-tag-flag">Visible en PDP</span>}
      {attr.is_exportable && <span className="attr-tag attr-tag-flag">Exportable</span>}
      {attr.is_localizable && <span className="attr-tag attr-tag-flag">Traducible</span>}
      {attr.regulation && <span className="attr-tag attr-tag-reg" title="Usado por el motor de compliance">⚖ {attr.regulation}</span>}
    </>
  );
}
