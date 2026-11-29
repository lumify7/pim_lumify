/** Overlay "Acceso restringido" de la maqueta. */
export function AccessBlocked() {
  return (
    <div className="access-blocked">
      <div className="access-blocked-icon">🔒</div>
      <div className="access-blocked-title">Acceso restringido</div>
      <div className="access-blocked-desc">No tienes permisos para acceder a este módulo.</div>
      <div className="access-blocked-hint">Contacta con tu administrador para solicitar acceso.</div>
    </div>
  );
}
