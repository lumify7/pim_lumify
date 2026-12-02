/** Utilidades del panel de plataforma. */
export const SUB_STATUS: Record<string, { label: string; tag: string }> = {
  trialing: { label: 'En prueba', tag: 'tag-blue' },
  active: { label: 'Activa', tag: 'tag-green' },
  past_due: { label: 'Pago pendiente', tag: 'tag-amber' },
  unpaid: { label: 'Impagada', tag: 'tag-red' },
  canceled: { label: 'Cancelada', tag: 'tag-gray' },
};

export const INVOICE_STATUS: Record<string, { label: string; tag: string }> = {
  draft: { label: 'Borrador', tag: 'tag-gray' },
  open: { label: 'Pendiente', tag: 'tag-amber' },
  paid: { label: 'Pagada', tag: 'tag-green' },
  void: { label: 'Anulada', tag: 'tag-gray' },
  uncollectible: { label: 'Incobrable', tag: 'tag-red' },
};

export const AUDIT_LABEL: Record<string, string> = {
  enter_workspace: 'Entró en el espacio', exit_workspace: 'Salió del espacio',
  suspend_organization: 'Suspendió la empresa', reactivate_organization: 'Reactivó la empresa',
  'subscriptions.insert': 'Creó la suscripción', 'subscriptions.update': 'Cambió la suscripción', 'subscriptions.delete': 'Eliminó la suscripción',
  'invoices.insert': 'Registró una factura', 'invoices.update': 'Modificó una factura', 'invoices.delete': 'Eliminó una factura',
  ticket_status: 'Cambió el estado de un ticket',
  'plans.insert': 'Creó un plan', 'plans.update': 'Modificó un plan', 'plans.delete': 'Eliminó un plan',
  'organization.delete': 'Eliminó la empresa',
};

export function formatMoney(cents: number | null | undefined, currency = 'EUR') {
  if (cents == null) return '—';
  return (cents / 100).toLocaleString('es-ES', { style: 'currency', currency, minimumFractionDigits: cents % 100 ? 2 : 0 });
}

/** «12,50» o «12.5» → 1250 céntimos (null si no es válido). */
export function parseMoney(input: string): number | null {
  const s = input.trim().replace(/\s|€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** % de uso respecto a un límite (null = sin límite). */
export function usagePct(used: number, limit: number | null) {
  if (!limit) return null;
  return Math.min(100, Math.round((used / limit) * 100));
}

/** Fecha ISO → valor de <input type="date"> (o '' si no hay). */
export const toDateInput = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '');
/** Valor de <input type="date"> → ISO al final del día (o null). */
export const fromDateInput = (v: string) => (v ? new Date(`${v}T23:59:59`).toISOString() : null);
