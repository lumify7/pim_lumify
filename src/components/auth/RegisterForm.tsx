'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { authErrorMessage } from '@/lib/utils';
import { openBilling } from '@/lib/billing';
import { PlanPicker, usePlansForSignup } from '@/components/auth/PlanPicker';

export function RegisterForm() {
  const router = useRouter();
  // Plan elegido en la página de precios (pim.lumify.es/precios)
  const initialPlan = useSearchParams().get('plan')?.slice(0, 50) ?? '';
  const { plans, trialDays } = usePlansForSignup();
  const [planCode, setPlanCode] = useState(initialPlan);
  const plan = plans.some((p) => p.code === planCode) ? planCode : plans[0]?.code ?? '';
  const [fullName, setFullName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim(), company_name: company.trim(), ...(plan ? { selected_plan: plan } : {}) },
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
      },
    });
    if (error) {
      setLoading(false);
      setError(authErrorMessage(error.message));
      return;
    }
    if (!data.session) {
      // Con confirmación de email: los datos de pago se completan al entrar por primera vez
      setLoading(false);
      setSent(true);
      return;
    }
    await supabase.rpc('touch_last_access');
    // Paso 2: datos de facturación y tarjeta en la página segura de Stripe
    const r = await openBilling(supabase, { action: 'checkout', plan_code: plan });
    if (r.url) return window.location.assign(r.url);
    // Si Stripe no responde, la cuenta ya existe: se completa en /alta
    router.replace('/alta');
    router.refresh();
  }

  if (sent) {
    return (
      <div>
        <div className="login-hint">
          <div className="hint-dot" />
          <div>
            Te hemos enviado un correo a <strong style={{ color: 'var(--text-primary)' }}>{email}</strong>.
            Ábrelo y confirma tu cuenta. Al entrar por primera vez completarás los datos de facturación y empezará tu prueba gratuita.
          </div>
        </div>
        <div className="login-links"><Link href="/login">← Volver a iniciar sesión</Link></div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <div style={{ display: 'flex', gap: 8, fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
        <span style={{ color: 'var(--accent)', fontWeight: 600 }}>1. Tu cuenta</span><span>→</span><span>2. Facturación y pago seguro</span>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="reg-name">Nombre y apellidos</label>
        <input className="form-input" id="reg-name" placeholder="Tu nombre" autoComplete="name" required
          value={fullName} onChange={(e) => setFullName(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="reg-company">Empresa</label>
        <input className="form-input" id="reg-company" placeholder="Nombre de tu empresa" autoComplete="organization" required
          value={company} onChange={(e) => setCompany(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="reg-email">Correo electrónico</label>
        <input className="form-input" type="email" id="reg-email" placeholder="tu@empresa.com" autoComplete="email" required
          value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="reg-pass">Contraseña</label>
        <input className="form-input" type="password" id="reg-pass" placeholder="Mínimo 8 caracteres" autoComplete="new-password" required
          value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>

      <PlanPicker plans={plans} trialDays={trialDays} value={plan} onChange={setPlanCode} />

      <button className="btn-login" type="submit" disabled={loading || !fullName || !company || !email || !password || !plan}>
        {loading ? 'Creando cuenta…' : trialDays > 0 ? 'Continuar · Datos de facturación →' : 'Continuar al pago →'}
      </button>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8, textAlign: 'center', lineHeight: 1.5 }}>
        En el siguiente paso introduces la razón social, el CIF, la dirección de facturación y la tarjeta en la página segura de Stripe.
      </div>
      {error && <div className="login-error" role="alert">{error}</div>}

      <div className="login-links">
        <span style={{ color: 'var(--text-muted)' }}>¿Ya tienes cuenta?</span>
        <Link href="/login">Iniciar sesión</Link>
      </div>
    </form>
  );
}
