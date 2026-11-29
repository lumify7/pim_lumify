/** Cabecera de módulo (.module-page-header de la maqueta). */
export function ModulePageHeader({
  icon, iconBg, title, subtitle, actions,
}: {
  icon: string; iconBg: string; title: string; subtitle?: React.ReactNode; actions?: React.ReactNode;
}) {
  return (
    <div className="module-page-header">
      <div className="module-page-icon" style={{ background: iconBg }}>{icon}</div>
      <div className="module-page-info">
        <div className="module-page-title">{title}</div>
        {subtitle && <div className="module-page-sub">{subtitle}</div>}
      </div>
      {actions && <div className="module-page-actions">{actions}</div>}
    </div>
  );
}
