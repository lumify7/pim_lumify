export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ');
}

/** Iniciales para el avatar: "María García" → "MG", "admin@x.io" → "AD". */
export function initials(nameOrEmail: string) {
  const base = nameOrEmail.includes('@') ? nameOrEmail.split('@')[0] : nameOrEmail;
  const parts = base.trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return base.slice(0, 2).toUpperCase();
}

/** Traduce los errores habituales de Supabase Auth al español. */
export function authErrorMessage(message: string | undefined) {
  if (!message) return 'Ha ocurrido un error. Inténtalo de nuevo.';
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Credenciales incorrectas. Inténtalo de nuevo.';
  if (m.includes('email not confirmed')) return 'Debes confirmar tu correo antes de iniciar sesión.';
  if (m.includes('user already registered')) return 'Ya existe una cuenta con este correo.';
  if (m.includes('password should be at least')) return 'La contraseña debe tener al menos 8 caracteres.';
  if (m.includes('email rate limit')) return 'Se ha alcanzado el límite de envío de correos. Inténtalo más tarde o contacta con soporte.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Demasiados intentos. Espera unos minutos.';
  if (m.includes('invalid email') || (m.includes('email address') && m.includes('invalid'))) return 'El correo electrónico no es válido.';
  if (m.includes('signups not allowed')) return 'El registro de nuevas cuentas está desactivado.';
  return message;
}
